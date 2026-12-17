// Modular UI/UX enhancements inspired by live Vietnamese student housing benchmarks:
// - 1-minute guided finder (4 tap-only steps -> live filtered results)
// - Interactive Leaflet + OpenStreetMap room map with university radius & Metro layer
// - Multi-photo thumbnail gallery switcher & per-person cost estimator
// - Nearby pass-đồ cross-discovery on room details

import type { PassItem, RoomListing } from "./api-types.js";
import {
  buildGoogleMapsUrl,
  estimateRoomLocation,
  formatCompactPriceVnd,
  formatDistanceLabel,
  HANOI_TRANSIT_STATIONS,
  HANOI_UNIVERSITIES,
  haversineKm,
  nearestUniversityForListing,
} from "./hanoi-places.js";

export type QuickFinderGoal = "listings" | "discover" | "pass";

export interface QuickFinderState {
  open: boolean;
  step: 0 | 1 | 2 | 3;
  goal: QuickFinderGoal;
  hubQuery: string;
  hubArea: string;
  budgetValue: string;
  preference: string;
}

export const uxState = {
  filterSheetOpen: null as null | "listings" | "pass" | "discover",
  listingsViewMode: "list" as "list" | "map",
  mapUniId: "ptit",
  mapRadiusKm: 3 as 1.5 | 3,
  mapShowTransit: typeof window !== "undefined" ? window.innerWidth > 640 : true,
  activeGalleryIndex: 0,
  nearbyPassItems: [] as PassItem[],
  nearbyPassForId: "",
  quickFinder: {
    open: false,
    step: 0,
    goal: "listings",
    hubQuery: "",
    hubArea: "",
    budgetValue: "",
    preference: "",
  } as QuickFinderState,
};

function esc(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[ch] ?? ch,
  );
}

export function resetQuickFinder(defaultGoal: QuickFinderGoal = "listings"): void {
  uxState.quickFinder = {
    open: true,
    step: 0,
    goal: defaultGoal,
    hubQuery: "",
    hubArea: "",
    budgetValue: "",
    preference: "",
  };
}

export function renderQuickFinderModal(): string {
  const qf = uxState.quickFinder;
  if (!qf.open) return "";

  const stepLabels = ["Mục tiêu", "Khu vực", "Ngân sách", "Ưu tiên"];
  let body = "";

  if (qf.step === 0) {
    const goals: Array<{ id: QuickFinderGoal; title: string; desc: string }> = [
      {
        id: "listings",
        title: "Tìm phòng trọ hoặc phòng ở ghép",
        desc: "Xem phòng gần trường rõ tiền cọc, điện nước và ước tính chi phí chia đầu người.",
      },
      {
        id: "discover",
        title: "Tìm bạn ở ghép hợp nếp sống",
        desc: "Lọc bạn cùng phòng theo giờ ngủ, mức độ dọn dẹp, điều hòa và ngân sách.",
      },
      {
        id: "pass",
        title: "Tìm đồ Pass sinh viên giá tốt",
        desc: "Bàn học, tủ lạnh mini, quạt, đồ tặng 0đ ngay quanh khu bạn chuẩn bị chuyển vào.",
      },
    ];
    body = `<h3>Bạn đang cần tìm gì trước?</h3>
      <p class="ux-qf-sub">Chọn nhanh 4 bước ngắn (khoảng 30 giây) để hệ thống lọc thẳng các lựa chọn sát nhất.</p>
      <div class="ux-qf-options">${goals
        .map(
          (g) => `<button type="button" class="ux-qf-opt ${qf.goal === g.id ? "is-selected" : ""}" data-action="qf-pick-goal" data-value="${g.id}">
            <strong>${esc(g.title)}</strong>
            <span>${esc(g.desc)}</span>
          </button>`,
        )
        .join("")}</div>`;
  } else if (qf.step === 1) {
    const hubs = [
      { label: "Gần PTIT và Mộ Lao", query: "Mộ Lao", area: "Hà Đông" },
      { label: "Gần ĐH Kiến Trúc và Văn Quán", query: "Văn Quán", area: "Hà Đông" },
      { label: "Gần ĐH Hà Nội và Triều Khúc", query: "Triều Khúc", area: "Thanh Xuân" },
      { label: "Khu vực Quận Hà Đông", query: "Hà Đông", area: "Hà Đông" },
      { label: "Khu vực Quận Thanh Xuân", query: "Thanh Xuân", area: "Thanh Xuân" },
      { label: "Khu vực Quận Cầu Giấy", query: "Cầu Giấy", area: "Cầu Giấy" },
      { label: "Tất cả 3 khu vực trên", query: "", area: "" },
    ];
    body = `<h3>Bạn muốn tìm quanh khu vực hoặc trường nào?</h3>
      <p class="ux-qf-sub">Hệ thống tự hiểu cả tên phường cũ và tên sau sáp nhập tại Hà Đông, Thanh Xuân, Cầu Giấy.</p>
      <div class="ux-qf-pill-grid">${hubs
        .map(
          (h) => `<button type="button" class="ux-qf-pill ${qf.hubQuery === h.query && qf.hubArea === h.area ? "is-selected" : ""}" data-action="qf-pick-hub" data-value="${esc(h.query)}" data-status="${esc(h.area)}">${esc(h.label)}</button>`,
        )
        .join("")}</div>`;
  } else if (qf.step === 2) {
    const budgets =
      qf.goal === "pass"
        ? [
            { label: "Chỉ xem đồ tặng miễn phí (0đ)", value: "0" },
            { label: "Dưới 300.000đ", value: "300000" },
            { label: "Dưới 800.000đ", value: "800000" },
            { label: "Dưới 2.000.000đ", value: "2000000" },
            { label: "Không giới hạn mức giá", value: "" },
          ]
        : [
            { label: "Dưới 2 triệu/tháng", value: "2000000" },
            { label: "Dưới 2,5 triệu/tháng", value: "2500000" },
            { label: "Dưới 3,5 triệu/tháng", value: "3500000" },
            { label: "Dưới 5 triệu/tháng", value: "5000000" },
            { label: "Linh hoạt theo phòng", value: "" },
          ];
    body = `<h3>Ngân sách tối đa bạn dự kiến?</h3>
      <p class="ux-qf-sub">Chọn mức giá phù hợp với túi tiền sinh viên để loại bớt tin quá tầm.</p>
      <div class="ux-qf-pill-grid">${budgets
        .map(
          (b) => `<button type="button" class="ux-qf-pill ${qf.budgetValue === b.value ? "is-selected" : ""}" data-action="qf-pick-budget" data-value="${esc(b.value)}">${esc(b.label)}</button>`,
        )
        .join("")}</div>`;
  } else {
    const prefs =
      qf.goal === "pass"
        ? [
            { label: "Bàn học và ghế", value: "study" },
            { label: "Tủ lạnh, quạt, đồ điện", value: "appliance" },
            { label: "Đồ bếp và gia dụng", value: "kitchen" },
            { label: "Xem mọi danh mục", value: "" },
          ]
        : qf.goal === "discover"
          ? [
              { label: "Ưu tiên sinh viên đã xác minh", value: "verified" },
              { label: "Ưu tiên cập nhật mới nhất", value: "newest" },
              { label: "Xếp theo điểm hợp nếp sống nhất", value: "match" },
            ]
          : [
              { label: "Tìm phòng ở ghép", value: "roommate" },
              { label: "Thuê nguyên phòng", value: "full-room" },
              { label: "Sang nhượng phòng", value: "sublease" },
              { label: "Xem tất cả loại phòng", value: "" },
            ];
    body = `<h3>Ưu tiên quan trọng nhất lúc này?</h3>
      <p class="ux-qf-sub">Bấm chọn để xem ngay danh sách kết quả phù hợp.</p>
      <div class="ux-qf-pill-grid">${prefs
        .map(
          (p) => `<button type="button" class="ux-qf-pill ${qf.preference === p.value ? "is-selected" : ""}" data-action="qf-finish" data-value="${esc(p.value)}">${esc(p.label)}</button>`,
        )
        .join("")}</div>`;
  }

  return `<div class="ux-modal-backdrop" role="dialog" aria-modal="true" aria-label="Gợi ý nhanh trong 1 phút">
    <div class="ux-modal-sheet">
      <div class="ux-modal-head">
        <div>
          <span class="ux-modal-step-text">Bước ${qf.step + 1} / 4 · ${stepLabels[qf.step]}</span>
          <div class="ux-qf-progress" aria-hidden="true">${stepLabels
            .map((_, idx) => `<span class="${idx <= qf.step ? "is-done" : ""}"></span>`)
            .join("")}</div>
        </div>
        <button type="button" class="ux-icon-close" data-action="qf-close" aria-label="Đóng">×</button>
      </div>
      <div class="ux-modal-body">${body}</div>
      <div class="ux-modal-foot">
        ${qf.step > 0 ? `<button type="button" class="btn btn-outline btn-sm" data-action="qf-back">← Quay lại</button>` : `<span class="fsmall muted">Không cần nhập biểu mẫu dài</span>`}
        <button type="button" class="btn btn-ghost btn-sm" data-action="qf-close">Để sau</button>
      </div>
    </div>
  </div>`;
}

export function renderInteractivePhotoGallery(
  photos: string[] | undefined,
  title: string,
): string {
  if (!photos?.length) return "";
  const safeIdx = Math.min(uxState.activeGalleryIndex, photos.length - 1);
  const activeUrl = photos[safeIdx];
  return `<div class="ux-gallery">
    <div class="ux-gallery-main">
      <img src="${esc(activeUrl)}" alt="${esc(title)} — ảnh ${safeIdx + 1}" loading="eager">
      <span class="ux-gallery-counter">${safeIdx + 1} / ${photos.length}</span>
    </div>
    ${
      photos.length > 1
        ? `<div class="ux-gallery-thumbs" role="list">${photos
            .map(
              (url, idx) => `<button type="button" class="ux-gallery-thumb ${idx === safeIdx ? "is-active" : ""}" data-action="ux-gallery-pick" data-id="${idx}" aria-label="Xem ảnh ${idx + 1}">
                <img src="${esc(url)}" alt="Ảnh thu nhỏ ${idx + 1}" loading="lazy">
              </button>`,
            )
            .join("")}</div>`
        : ""
    }
  </div>`;
}

export function renderDetailCostExtras(item: RoomListing, money: (n: number) => string): string {
  const lt = item.specs?.listing_type ?? "roommate";
  const estTotal = item.estimated_monthly_total ?? item.price;
  const splitCount = lt === "full-room" ? Math.max(2, item.slots || 2) : 1;
  const perPerson = splitCount > 1 ? Math.round(estTotal / splitCount) : estTotal;
  const near = nearestUniversityForListing(item.id, item.area, item.title);
  const mapsUrl = buildGoogleMapsUrl(item.area);

  return `<div class="ux-detail-highlights">
    <div class="ux-detail-highlight-card">
      <span>Ước tính chia mỗi người</span>
      <strong>${money(perPerson)}<small>/tháng</small></strong>
      <small class="muted">${splitCount > 1 ? `Nếu chia ${splitCount} người ở ghép` : "Theo chi phí 1 chỗ ở ghép"}</small>
    </div>
    <div class="ux-detail-highlight-card">
      <span>Khoảng cách ước lượng</span>
      <strong>${esc(near.label)}</strong>
      <small class="muted">Ước lượng theo khu vực ${esc(item.area)}</small>
    </div>
    <a class="ux-maps-pill" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
      <span>Xem khu vực trên Google Maps</span>
    </a>
  </div>`;
}

export function renderNearbyPassStrip(
  items: PassItem[],
  area: string,
  money: (n: number) => string,
  passLink: (id: string) => string,
): string {
  if (!items.length) return "";
  return `<section class="panel ux-nearby-pass">
    <div class="ux-nearby-head">
      <div>
        <h2>Đồ sinh viên đang pass gần ${esc(area)}</h2>
        <p class="fsmall muted">Dọn phòng mới đỡ tốn mua đồ mới — xem trực tiếp đồ đang pass trong khu vực.</p>
      </div>
      <a class="btn btn-outline btn-sm" href="/?pass-do=all" data-page="pass-market">Xem Chợ Pass đồ</a>
    </div>
    <div class="ux-nearby-grid">${items
      .slice(0, 3)
      .map((it) => {
        const isFree = it.price === 0 || it.condition === "free";
        return `<a class="ux-nearby-card" href="${passLink(it.id)}" data-action="view-pass" data-id="${esc(it.id)}">
          <div class="ux-nearby-thumb">
            ${
              it.photos?.[0]
                ? `<img src="${esc(it.photos[0])}" alt="${esc(it.title)}" loading="lazy">`
                : `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`
            }
          </div>
          <div class="ux-nearby-info">
            <strong>${esc(it.title)}</strong>
            <span class="ux-nearby-price ${isFree ? "is-free" : ""}">${isFree ? "Tặng 0đ" : money(it.price)}</span>
            <small class="muted">${esc(it.area)}</small>
          </div>
        </a>`;
      })
      .join("")}</div>
  </section>`;
}

export function renderListingsMapSection(
  listings: RoomListing[],
  listingLink: (id: string) => string,
): string {
  const activeUni =
    HANOI_UNIVERSITIES.find((u) => u.id === uxState.mapUniId) ?? HANOI_UNIVERSITIES[0];

  const enriched = listings.map((item) => {
    const pos = estimateRoomLocation(item.id, item.area, item.title);
    const distKm = haversineKm(activeUni.lat, activeUni.lng, pos.lat, pos.lng);
    return { item, pos, distKm };
  });
  const inRadius = enriched
    .filter((x) => x.distKm <= uxState.mapRadiusKm)
    .sort((a, b) => a.distKm - b.distKm);

  return `<section class="ux-map-section">
    <div class="ux-map-toolbar">
      <div class="ux-map-uni-chips" role="group" aria-label="Chọn mốc trường đại học">
        ${HANOI_UNIVERSITIES.map(
          (u) => `<button type="button" class="ux-chip-btn ${u.id === activeUni.id ? "is-active" : ""}" data-action="ux-map-uni" data-id="${esc(u.id)}">${esc(u.shortName)}</button>`,
        ).join("")}
      </div>
      <div class="ux-map-controls">
        <button type="button" class="ux-chip-btn ${uxState.mapRadiusKm === 1.5 ? "is-active" : ""}" data-action="ux-map-radius" data-value="1.5">Bán kính 1,5 km</button>
        <button type="button" class="ux-chip-btn ${uxState.mapRadiusKm === 3 ? "is-active" : ""}" data-action="ux-map-radius" data-value="3">Bán kính 3 km</button>
        <button type="button" class="ux-chip-btn ${uxState.mapShowTransit ? "is-active" : ""}" data-action="ux-map-transit">${uxState.mapShowTransit ? "Đang hiện ga tàu điện" : "Hiện ga tàu điện"}</button>
      </div>
    </div>
    <div class="ux-map-notice">
      Vị trí ghim trên bản đồ ước lượng theo khu vực và phường người đăng khai báo — luôn xác nhận địa chỉ chính xác trước khi hẹn xem phòng.
    </div>
    <div class="ux-map-split">
      <div class="ux-map-canvas-wrap">
        <div id="ux-leaflet-map" class="ux-leaflet-map" aria-label="Bản đồ phòng trọ quanh ${esc(activeUni.shortName)}">
          <div class="ux-map-loading">Đang mở bản đồ quanh ${esc(activeUni.shortName)}…</div>
        </div>
      </div>
      <div class="ux-map-list">
        <div class="ux-map-list-head">
          <strong>Quanh ${esc(activeUni.shortName)} (${uxState.mapRadiusKm} km)</strong>
          <span>${inRadius.length} / ${listings.length} tin</span>
        </div>
        ${
          inRadius.length
            ? inRadius
                .map(
                  ({ item, distKm }) => `<a class="ux-map-item" href="${listingLink(item.id)}" data-action="view-listing" data-id="${esc(item.id)}">
                    <div class="ux-map-item-top">
                      <span class="ux-map-dist">${esc(formatDistanceLabel(distKm))}</span>
                      <span class="ux-map-price">${esc(formatCompactPriceVnd(item.estimated_monthly_total ?? item.price))}/tháng</span>
                    </div>
                    <strong>${esc(item.title)}</strong>
                    <small class="muted">${esc(item.area)}${item.specs?.area_m2 ? ` · ${item.specs.area_m2} m²` : ""}</small>
                  </a>`,
                )
                .join("")
            : `<div class="ux-map-empty">Chưa có tin nào trong vòng ${uxState.mapRadiusKm} km quanh ${esc(activeUni.shortName)}. Hãy thử đổi trường khác hoặc mở bán kính 3 km.</div>`
        }
      </div>
    </div>
  </section>`;
}

interface LeafletLike {
  map: (el: HTMLElement, opts?: Record<string, unknown>) => {
    setView: (latlng: [number, number], zoom: number) => unknown;
    remove: () => void;
  };
  tileLayer: (url: string, opts?: Record<string, unknown>) => { addTo: (m: unknown) => void };
  circle: (latlng: [number, number], opts?: Record<string, unknown>) => { addTo: (m: unknown) => void };
  divIcon: (opts: Record<string, unknown>) => unknown;
  marker: (latlng: [number, number], opts?: Record<string, unknown>) => {
    addTo: (m: unknown) => { bindPopup: (html: string) => void };
  };
}

let leafletPromise: Promise<LeafletLike | null> | null = null;
let activeMapInstance: { remove: () => void } | null = null;

function ensureLeafletLoaded(): Promise<LeafletLike | null> {
  const win = window as unknown as { L?: LeafletLike };
  if (win.L) return Promise.resolve(win.L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve) => {
    if (!document.querySelector('link[data-rm-leaflet="1"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.dataset.rmLeaflet = "1";
      document.head.appendChild(link);
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.onload = () => resolve((window as unknown as { L?: LeafletLike }).L ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return leafletPromise;
}

export function destroyListingsMap(): void {
  if (activeMapInstance) {
    try {
      activeMapInstance.remove();
    } catch {
      // ignore teardown errors
    }
    activeMapInstance = null;
  }
}

export async function mountListingsMap(
  listings: RoomListing[],
  listingLink: (id: string) => string,
): Promise<void> {
  destroyListingsMap();
  const container = document.getElementById("ux-leaflet-map");
  if (!container) return;

  const activeUni =
    HANOI_UNIVERSITIES.find((u) => u.id === uxState.mapUniId) ?? HANOI_UNIVERSITIES[0];

  const L = await ensureLeafletLoaded();
  if (!document.getElementById("ux-leaflet-map")) return;
  if (!L) {
    container.innerHTML = `<div class="ux-map-fallback">
      <strong>Bản đồ trực tuyến tạm không tải được trên kết nối này</strong>
      <p class="fsmall muted">Bạn vẫn xem được khoảng cách ước lượng tới ${esc(activeUni.shortName)} ở cột danh sách bên cạnh, hoặc mở thẳng khu vực trên Google Maps.</p>
      <a class="btn btn-outline btn-sm" href="${esc(buildGoogleMapsUrl(activeUni.name))}" target="_blank" rel="noopener noreferrer">Mở ${esc(activeUni.shortName)} trên Google Maps</a>
    </div>`;
    return;
  }

  container.innerHTML = "";
  const map = L.map(container, { scrollWheelZoom: false });
  activeMapInstance = map;
  map.setView([activeUni.lat, activeUni.lng], uxState.mapRadiusKm === 1.5 ? 14 : 13);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap",
    maxZoom: 18,
  }).addTo(map);

  L.circle([activeUni.lat, activeUni.lng], {
    radius: uxState.mapRadiusKm * 1000,
    color: "#0f3d32",
    weight: 2,
    dashArray: "6 6",
    fillColor: "#0f3d32",
    fillOpacity: 0.08,
  }).addTo(map);

  for (const uni of HANOI_UNIVERSITIES) {
    const isMain = uni.id === activeUni.id;
    const icon = L.divIcon({
      className: `ux-map-pin-uni ${isMain ? "is-main" : ""}`,
      html: `<span>${esc(uni.shortName)}</span>`,
      iconSize: [0, 0],
    });
    L.marker([uni.lat, uni.lng], { icon, zIndexOffset: isMain ? 300 : 100 })
      .addTo(map)
      .bindPopup(`<strong>${esc(uni.name)}</strong><br><small>${esc(uni.area)}</small>`);
  }

  if (uxState.mapShowTransit) {
    for (const st of HANOI_TRANSIT_STATIONS) {
      const icon = L.divIcon({
        className: "ux-map-pin-metro",
        html: `<span>${esc(st.shortName)}</span>`,
        iconSize: [0, 0],
      });
      L.marker([st.lat, st.lng], { icon, zIndexOffset: -100 })
        .addTo(map)
        .bindPopup(`<strong>${esc(st.name)}</strong>`);
    }
  }

  for (const item of listings) {
    const pos = estimateRoomLocation(item.id, item.area, item.title);
    const priceTag = formatCompactPriceVnd(item.estimated_monthly_total ?? item.price);
    const icon = L.divIcon({
      className: "ux-map-pin-room",
      html: `<span>${esc(priceTag)}</span>`,
      iconSize: [0, 0],
    });
    const popupHtml = `<div class="ux-map-popup">
      <strong>${esc(item.title)}</strong>
      <div>${esc(priceTag)}/tháng · ${esc(item.area)}</div>
      <a href="${esc(listingLink(item.id))}" data-action="view-listing" data-id="${esc(item.id)}">Xem chi tiết phòng →</a>
    </div>`;
    L.marker([pos.lat, pos.lng], { icon, zIndexOffset: 200 }).addTo(map).bindPopup(popupHtml);
  }
}
