import type {
  Habit,
  Me,
  PilotAdminCreatedCodeDto,
  PilotAdminMatchDto,
  PilotAdminMetricsDto,
  PilotAdminParticipantDto,
  PilotAdminProfileDto,
  PilotAdminShortageReasonDto,
  PilotArea,
  PilotHousingStatus,
  PilotInviteCheckDto,
  PilotInvitesBoxDto,
  PilotProfileDto,
  PilotProfileResponseDto,
  PilotStatusDto,
  PilotSuggestionCandidateDto,
  PilotSuggestionsDto,
  PilotUnderstanding,
} from "./api-types.js";

export type PilotSubTab = "suggestions" | "invites" | "profile";
export type PilotAdminSubTab = "codes" | "profiles" | "matches" | "shortages" | "metrics";

export interface PilotHostCallbacks {
  api: <T = unknown>(path: string, init?: RequestInit) => Promise<T>;
  send: <T = unknown>(path: string, data?: object, method?: string) => Promise<T>;
  notify: (message: string, bad?: boolean) => void;
  render: () => void;
  getMe: () => Me | null;
  refreshMe: () => Promise<Me | null>;
  logout: () => Promise<void>;
  exitToHome: () => void;
}

const PILOT_AREAS: readonly PilotArea[] = ["Hà Đông", "Thanh Xuân", "Cầu Giấy"];

const HOUSING_LABELS: Record<PilotHousingStatus, string> = {
  has_room: "Đã có phòng, cần tìm bạn ở ghép",
  need_room: "Chưa có phòng, muốn tìm phòng ở ghép",
  flexible: "Linh hoạt (ghép phòng sẵn hoặc cùng tìm)",
};

const UNDERSTANDING_OPTIONS: ReadonlyArray<{
  value: PilotUnderstanding;
  label: string;
}> = [
  { value: "very_clear", label: "Rất rõ ràng, dễ hiểu" },
  { value: "somewhat_clear", label: "Hiểu một phần, cần hỏi thêm" },
  { value: "not_clear", label: "Chưa rõ ràng" },
  { value: "not_applicable", label: "Không áp dụng (chỉ xem hồ sơ cơ bản)" },
];

const HABIT_CATALOG: ReadonlyArray<{
  key: Habit;
  label: string;
  options: readonly [string, string, string, string, string];
}> = [
  {
    key: "sleep",
    label: "Giờ giấc ngủ",
    options: [
      "1 · Trước 22 giờ",
      "2 · 22 giờ đến 23 giờ",
      "3 · 23 giờ đến 0 giờ",
      "4 · 0 giờ đến 1 giờ",
      "5 · Sau 1 giờ",
    ],
  },
  {
    key: "clean",
    label: "Mức độ dọn dẹp",
    options: [
      "1 · Dọn khi cần",
      "2 · Dọn mỗi vài ngày",
      "3 · Dọn gọn cuối ngày",
      "4 · Giữ gọn hằng ngày",
      "5 · Rửa dọn ngay sau khi dùng",
    ],
  },
  {
    key: "guests",
    label: "Tần suất có khách",
    options: [
      "1 · Hầu như không",
      "2 · Khoảng 1 lần/tháng",
      "3 · 2 đến 3 lần/tháng",
      "4 · Khoảng 1 lần/tuần",
      "5 · Vài lần/tuần trở lên",
    ],
  },
  {
    key: "pets",
    label: "Thú cưng trong phòng",
    options: [
      "1 · Không có thú cưng",
      "2 · Hiếm khi có khách mang đến",
      "3 · Thỉnh thoảng trông giúp",
      "4 · Ở vài ngày mỗi tuần",
      "5 · Sống cùng nhà hằng ngày",
    ],
  },
];

const PRD_SAMPLE_MATCH = {
  fit_points:
    "Cả hai đang tìm bạn ở ghép tại Hà Đông với khung ngân sách và thời điểm chuyển vào gần nhau.",
  difference_notes:
    "Hai hồ sơ có khác biệt nhẹ về giờ giấc sinh hoạt buổi tối và nhịp dọn dẹp chung.",
  suggested_question:
    "Bạn thường sinh hoạt vào khung giờ nào, và bạn linh hoạt ra sao khi lịch sinh hoạt của bạn cùng phòng khác mình?",
};

// In-memory only: invite code is NEVER persisted to localStorage, sessionStorage, or query strings.
export const pilotState = {
  inviteCode: "" as string,
  inviteInfo: null as PilotInviteCheckDto | null,
  inviteError: "" as string,
  loading: false,
  busy: false,
  error: "" as string,
  authMode: "register" as "login" | "register",
  status: null as PilotStatusDto | null,
  profile: null as PilotProfileDto | null,
  profileComplete: false,
  profileSavedNotice: false,
  suggestions: null as PilotSuggestionsDto | null,
  invitesBox: null as PilotInvitesBoxDto | null,
  subTab: "suggestions" as PilotSubTab,
  activeDrawer: null as { matchId: string; mode: "invite" | "skip" } | null,
  // Admin Pilot state (never stores or renders user emails)
  adminSubTab: "codes" as PilotAdminSubTab,
  adminLoading: false,
  adminError: "" as string,
  adminLoaded: false,
  adminCreatedCode: null as PilotAdminCreatedCodeDto | null,
  adminParticipants: [] as PilotAdminParticipantDto[],
  adminProfiles: [] as PilotAdminProfileDto[],
  adminMatches: [] as PilotAdminMatchDto[],
  adminShortages: [] as PilotAdminShortageReasonDto[],
  adminMetrics: null as PilotAdminMetricsDto | null,
  editingMatchId: "" as string,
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

function formatBudget(min: number, max: number): string {
  const fmt = (k: number) =>
    k >= 1000
      ? `${(k / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu`
      : `${k.toLocaleString("vi-VN")} nghìn`;
  return `${fmt(min)} đến ${fmt(max)}/tháng`;
}

function formatDateTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString("vi-VN", {
    hour12: false,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRate(rate: number | null): string {
  if (rate === null) return "Không tính được";
  return `${(rate * 100).toFixed(1)}%`;
}

export function resetPilotSessionState(): void {
  pilotState.inviteCode = "";
  pilotState.inviteInfo = null;
  pilotState.inviteError = "";
  pilotState.busy = false;
  pilotState.authMode = "register";
  pilotState.status = null;
  pilotState.profile = null;
  pilotState.profileComplete = false;
  pilotState.profileSavedNotice = false;
  pilotState.suggestions = null;
  pilotState.invitesBox = null;
  pilotState.subTab = "suggestions";
  pilotState.activeDrawer = null;
  pilotState.error = "";
  pilotState.adminLoaded = false;
  pilotState.adminCreatedCode = null;
  pilotState.adminParticipants = [];
  pilotState.adminProfiles = [];
  pilotState.adminMatches = [];
  pilotState.adminShortages = [];
  pilotState.adminMetrics = null;
  pilotState.editingMatchId = "";
}

/**
 * Detect /pilot or /pilot/:code from the current location.
 * Immediately strips the invite code from the address bar via history.replaceState
 * and retains it strictly in module memory for this tab session.
 */
export function capturePilotRouteFromLocation(): boolean {
  const match = location.pathname.match(/^\/pilot(?:\/([^/?#]+))?\/?$/i);
  if (!match) return false;
  if (match[1]) {
    try {
      pilotState.inviteCode = decodeURIComponent(match[1]).trim();
    } catch {
      pilotState.inviteCode = match[1].trim();
    }
    pilotState.inviteInfo = null;
    pilotState.inviteError = "";
    history.replaceState(null, "", "/pilot");
  }
  return true;
}

export async function loadPilotFlow(host: PilotHostCallbacks): Promise<void> {
  pilotState.loading = true;
  pilotState.error = "";
  host.render();
  try {
    if (pilotState.inviteCode && !pilotState.inviteInfo) {
      try {
        pilotState.inviteInfo = await host.send<PilotInviteCheckDto>(
          "/pilot/invite/check",
          { invite_code: pilotState.inviteCode },
          "POST",
        );
        pilotState.inviteError = "";
      } catch (err) {
        pilotState.inviteInfo = null;
        pilotState.inviteError =
          err instanceof Error
            ? err.message
            : "Liên kết mời thử nghiệm không hợp lệ hoặc đã hết hạn.";
      }
    }

    const me = host.getMe();
    if (!me) {
      pilotState.status = null;
      pilotState.profile = null;
      pilotState.profileComplete = false;
      pilotState.suggestions = null;
      pilotState.invitesBox = null;
      return;
    }

    const status = await host.api<PilotStatusDto>("/pilot/status");
    pilotState.status = status;

    if (status.consent_status !== "accepted") {
      pilotState.profile = null;
      pilotState.profileComplete = false;
      pilotState.suggestions = null;
      pilotState.invitesBox = null;
      return;
    }

    // Once enrolled and accepted, no longer need the invite code in memory.
    pilotState.inviteCode = "";

    const profileRes = await host.api<PilotProfileResponseDto>("/pilot/profile");
    pilotState.profile = profileRes.profile;
    pilotState.profileComplete = profileRes.profile_complete;

    if (!profileRes.profile_complete) {
      pilotState.suggestions = null;
      pilotState.invitesBox = null;
      pilotState.subTab = "profile";
      return;
    }

    if (pilotState.subTab === "suggestions") {
      const [suggestions, invitesBox] = await Promise.all([
        host.api<PilotSuggestionsDto>("/pilot/suggestions"),
        host.api<PilotInvitesBoxDto>("/pilot/invites"),
      ]);
      pilotState.suggestions = suggestions;
      pilotState.invitesBox = invitesBox;
    } else {
      pilotState.invitesBox = await host.api<PilotInvitesBoxDto>("/pilot/invites");
    }
  } catch (err) {
    pilotState.error =
      err instanceof Error ? err.message : "Không thể tải luồng thử nghiệm.";
  } finally {
    pilotState.loading = false;
    host.render();
  }
}

export async function loadAdminPilotData(host: PilotHostCallbacks): Promise<void> {
  pilotState.adminLoading = true;
  pilotState.adminError = "";
  host.render();
  try {
    const [participants, profiles, matches, shortages, metrics] =
      await Promise.all([
        host.api<{ participants: PilotAdminParticipantDto[]; total: number }>(
          "/admin/pilot/participants",
        ),
        host.api<{ profiles: PilotAdminProfileDto[]; total: number }>(
          "/admin/pilot/profiles",
        ),
        host.api<{ matches: PilotAdminMatchDto[]; total: number }>(
          "/admin/pilot/matches",
        ),
        host.api<{ reasons: PilotAdminShortageReasonDto[]; total: number }>(
          "/admin/pilot/shortage-reasons",
        ),
        host.api<PilotAdminMetricsDto>("/admin/pilot/metrics"),
      ]);
    pilotState.adminParticipants = participants.participants;
    pilotState.adminProfiles = profiles.profiles;
    pilotState.adminMatches = matches.matches;
    pilotState.adminShortages = shortages.reasons;
    pilotState.adminMetrics = metrics;
    pilotState.adminLoaded = true;
  } catch (err) {
    pilotState.adminError =
      err instanceof Error
        ? err.message
        : "Không thể tải dữ liệu quản trị Pilot.";
  } finally {
    pilotState.adminLoading = false;
    host.render();
  }
}

function currentStepIndex(me: Me | null): number {
  if (!me || pilotState.status?.consent_status !== "accepted") return 1;
  if (!pilotState.profileComplete) return 2;
  if (pilotState.subTab === "invites") return 4;
  if (pilotState.subTab === "profile") return 2;
  return 3;
}

function renderStepper(me: Me | null): string {
  const activeStep = currentStepIndex(me);
  const steps = [
    { idx: 1, label: "Đồng ý" },
    { idx: 2, label: "Hồ sơ" },
    { idx: 3, label: "Gợi ý" },
    { idx: 4, label: "Lời mời" },
  ];
  return `<ol class="pilot-stepper" aria-label="Tiến trình thử nghiệm">${steps
    .map((s) => {
      const done =
        (s.idx === 1 && pilotState.status?.consent_status === "accepted") ||
        (s.idx === 2 && pilotState.profileComplete) ||
        (s.idx === 3 &&
          pilotState.profileComplete &&
          pilotState.subTab === "invites");
      const cls =
        s.idx === activeStep
          ? "is-active"
          : done
            ? "is-done"
            : "";
      return `<li class="pilot-step ${cls}"><span class="pilot-step-num">Bước ${s.idx}</span><span class="pilot-step-label">${s.label}</span></li>`;
    })
    .join("")}</ol>`;
}

function renderInlineAuthCard(): string {
  const isReg = pilotState.authMode === "register";
  const authSubtitle = pilotState.inviteCode
    ? `Mã mời của bạn được giữ trong phiên trang hiện tại để quay lại đúng bước đồng ý ngay sau khi ${isReg ? "đăng ký" : "đăng nhập"}.`
    : `Đăng nhập tài khoản đã tham gia hoặc tạo tài khoản mới. Nếu bạn vừa tải lại trang trước khi đồng ý, bạn có thể nhập lại mã mời ở mục bên dưới.`;
  return `<section class="pilot-card">
    <div class="pilot-card-header">
      <h2 class="pilot-section-title">${isReg ? "Tạo tài khoản để tiếp tục" : "Đăng nhập tài khoản hiện có"}</h2>
      <p class="pilot-subtitle">${authSubtitle}</p>
    </div>
    <div class="pilot-tabs" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      <button type="button" class="pilot-tab ${isReg ? "is-active" : ""}" data-pilot-action="auth-mode" data-mode="register">Đăng ký mới</button>
      <button type="button" class="pilot-tab ${!isReg ? "is-active" : ""}" data-pilot-action="auth-mode" data-mode="login">Đã có tài khoản</button>
    </div>
    <form class="pilot-form" data-pilot-form="auth">
      ${
        isReg
          ? `<div class="pilot-field">
              <label for="pilot-auth-name">Tên hiển thị</label>
              <input id="pilot-auth-name" class="pilot-input" name="name" type="text" required minlength="2" maxlength="60" placeholder="Ví dụ: Nguyễn Minh Anh" autocomplete="name">
            </div>`
          : ""
      }
      <div class="pilot-field">
        <label for="pilot-auth-email">Email tài khoản</label>
        <input id="pilot-auth-email" class="pilot-input" name="email" type="email" required maxlength="130" placeholder="ban@email.com" autocomplete="email">
        <span class="pilot-hint">Email tài khoản tuyệt đối không hiển thị với người khác trước khi cả hai bên đồng ý lời mời.</span>
      </div>
      <div class="pilot-field">
        <label for="pilot-auth-password">Mật khẩu</label>
        <input id="pilot-auth-password" class="pilot-input" name="password" type="password" required minlength="${isReg ? "10" : "1"}" maxlength="128" placeholder="${isReg ? "Tối thiểu 10 ký tự gồm cả chữ và số" : "Nhập mật khẩu tài khoản"}" autocomplete="${isReg ? "new-password" : "current-password"}">
      </div>
      ${
        isReg
          ? `<div class="pilot-field">
              <label for="pilot-auth-confirm">Nhập lại mật khẩu</label>
              <input id="pilot-auth-confirm" class="pilot-input" name="confirm_password" type="password" required minlength="10" maxlength="128" placeholder="Nhập lại mật khẩu" autocomplete="new-password">
            </div>
            <label class="pilot-check">
              <input type="checkbox" name="adult" required>
              <span>Tôi xác nhận từ 18 tuổi trở lên và đồng ý tạo tài khoản thử nghiệm.</span>
            </label>`
          : ""
      }
      <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>
        ${pilotState.busy ? "Đang xử lý..." : isReg ? "Đăng ký và tiếp tục" : "Đăng nhập và tiếp tục"}
      </button>
    </form>
  </section>`;
}

function renderManualCodeEntryCard(): string {
  return `<section class="pilot-card">
    <div class="pilot-card-header">
      <h2 class="pilot-section-title">Nhập mã mời thử nghiệm</h2>
      <p class="pilot-subtitle">Nếu bạn vừa tải lại trang trước khi hoàn tất bước đồng ý, hãy mở lại liên kết mời do nhóm gửi hoặc dán mã mời vào ô dưới đây.</p>
    </div>
    <form class="pilot-form" data-pilot-form="check-code">
      <div class="pilot-field">
        <label for="pilot-manual-code">Mã mời thử nghiệm</label>
        <input id="pilot-manual-code" class="pilot-input" name="invite_code" type="password" required minlength="8" maxlength="128" placeholder="Dán mã mời tại đây" autocomplete="off">
      </div>
      <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>Kiểm tra mã mời</button>
    </form>
  </section>`;
}

function renderStep1Consent(me: Me | null): string {
  const info = pilotState.inviteInfo;
  const st = pilotState.status;

  if (pilotState.inviteError && (!st || !st.enrolled)) {
    return `<section class="pilot-card">
      <div class="pilot-card-header">
        <h1 class="pilot-title">Liên kết mời không còn hiệu lực</h1>
      </div>
      <div class="pilot-notice is-error">${esc(pilotState.inviteError)}</div>
      <p class="pilot-subtitle">Vui lòng kiểm tra lại đường dẫn nhóm đã gửi cho bạn hoặc liên hệ thành viên nhóm thử nghiệm để nhận liên kết mới.</p>
      <div class="pilot-btn-row">
        <button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="exit-home">Về trang chủ</button>
      </div>
    </section>
    ${renderManualCodeEntryCard()}`;
  }

  const noticeBlock = info
    ? `<section class="pilot-card">
        <div class="pilot-card-header">
          <h1 class="pilot-title">Thử nghiệm tìm bạn ở ghép tại Hà Đông</h1>
          <p class="pilot-subtitle">${esc(info.purpose)}</p>
        </div>
        <div class="pilot-notice">${esc(info.data_notice)}</div>
        <div class="pilot-notice is-warn"><strong>Minh bạch quy trình:</strong> ${esc(info.disclosure)}</div>
      </section>`
    : `<section class="pilot-card">
        <div class="pilot-card-header">
          <h1 class="pilot-title">Chương trình thử nghiệm tìm bạn ở ghép</h1>
          <p class="pilot-subtitle">Hồ sơ thử nghiệm của bạn được tách riêng khỏi danh sách khám phá công khai và chỉ được nhóm dùng để đối chiếu thủ công khi bạn đồng ý.</p>
        </div>
        <div class="pilot-notice is-warn"><strong>Minh bạch quy trình:</strong> Nội dung ghép và giải thích tương thích do nhóm chuẩn bị thủ công từ thông tin người dùng tự khai, không phải kết quả đã được xác minh độc lập.</div>
      </section>`;

  if (!me) {
    return `${noticeBlock}${renderInlineAuthCard()}${!pilotState.inviteCode ? renderManualCodeEntryCard() : ""}`;
  }

  const statusBanner =
    st?.consent_status === "withdrawn"
      ? `<div class="pilot-notice is-warn"><strong>Bạn đã rút lại đồng ý hiển thị.</strong> Hồ sơ thử nghiệm và lời mời thử nghiệm cũ đã được xóa khỏi hệ thống. Nếu muốn tham gia lại, bạn cần đồng ý lại bằng mã mời còn hiệu lực và điền lại hồ sơ mới.</div>`
      : st?.consent_status === "declined"
        ? `<div class="pilot-notice is-warn"><strong>Bạn đã chọn không đồng ý trước đó.</strong> Hồ sơ của bạn không được đưa vào đối chiếu. Bạn vẫn có thể chọn đồng ý bên dưới nếu muốn tham gia.</div>`
        : "";

  const needsCodeForAction = !pilotState.inviteCode && !st?.enrolled;

  return `${noticeBlock}
    <section class="pilot-card">
      <div class="pilot-card-header">
        <h2 class="pilot-section-title">Bước 1 · Đồng ý hiển thị hồ sơ cho nhóm đối chiếu</h2>
        <p class="pilot-subtitle">Chọn đồng ý để bắt đầu điền hồ sơ thử nghiệm. Nếu chọn không đồng ý, hồ sơ của bạn sẽ không được đưa vào đối chiếu thủ công.</p>
      </div>
      ${statusBanner}
      ${
        needsCodeForAction
          ? `<div class="pilot-notice is-warn">Chưa có mã mời trong phiên hiện tại. Hãy mở lại liên kết mời hoặc nhập mã mời bên dưới trước khi xác nhận đồng ý.</div>`
          : `<div class="pilot-btn-row is-stack">
              <button type="button" class="pilot-btn pilot-btn-primary" data-pilot-action="consent-accept" ${pilotState.busy ? "disabled" : ""}>
                ${pilotState.busy ? "Đang lưu lựa chọn..." : "Tôi đồng ý hiển thị hồ sơ thử nghiệm"}
              </button>
              <button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="consent-decline" ${pilotState.busy ? "disabled" : ""}>
                Không đồng ý tham gia
              </button>
            </div>`
      }
    </section>
    ${!pilotState.inviteCode ? renderManualCodeEntryCard() : ""}`;
}

function renderProfileStep(): string {
  const p = pilotState.profile;
  const areaDefault: PilotArea =
    p?.area ??
    (pilotState.inviteInfo &&
    (PILOT_AREAS as readonly string[]).includes(pilotState.inviteInfo.area_default)
      ? (pilotState.inviteInfo.area_default as PilotArea)
      : "Hà Đông");
  const housing: PilotHousingStatus = p?.housing_status ?? "need_room";
  const moveInDays = p?.move_in_days ?? 30;
  const budgetMin = p?.budget_min ?? 1500;
  const budgetMax = p?.budget_max ?? 2500;
  const gender = p?.gender ?? "Không công khai";
  const preferredGender = p?.preferred_gender ?? "Không quan trọng";
  const habits = p?.habits ?? { sleep: 2, clean: 4, guests: 2, pets: 1 };
  const tolerances = p?.tolerances ?? {
    sleep: [1, 4],
    clean: [3, 5],
    guests: [1, 3],
    pets: [1, 3],
  };

  return `<section class="pilot-card">
    <div class="pilot-card-header">
      <h1 class="pilot-title">Hồ sơ thử nghiệm của bạn</h1>
      <p class="pilot-subtitle">Thông tin này chỉ lưu trong luồng thử nghiệm để nhóm đối chiếu thủ công, không làm thay đổi hay công khai hồ sơ ngoài luồng.</p>
    </div>
    ${
      pilotState.profileSavedNotice
        ? `<div class="pilot-notice is-success"><strong>Đã lưu hồ sơ thử nghiệm.</strong> Bạn có thể xem gợi ý phù hợp ngay bây giờ hoặc chỉnh sửa lại bất cứ lúc nào.</div>`
        : ""
    }
    <form class="pilot-form" data-pilot-form="profile">
      <div class="pilot-field">
        <label for="pilot-housing">Tình trạng chỗ ở hiện tại</label>
        <select id="pilot-housing" class="pilot-select" name="housing_status" required>
          ${(Object.entries(HOUSING_LABELS) as [PilotHousingStatus, string][])
            .map(
              ([val, label]) =>
                `<option value="${val}" ${housing === val ? "selected" : ""}>${esc(label)}</option>`,
            )
            .join("")}
        </select>
      </div>

      <div class="pilot-grid-2">
        <div class="pilot-field">
          <label for="pilot-area">Khu vực tìm ở ghép</label>
          <select id="pilot-area" class="pilot-select" name="area" required>
            ${PILOT_AREAS.map(
              (a) => `<option value="${esc(a)}" ${areaDefault === a ? "selected" : ""}>${esc(a)}</option>`,
            ).join("")}
          </select>
          <span class="pilot-hint">Mặc định Hà Đông; đợt thử hỗ trợ 3 khu vực.</span>
        </div>

        <div class="pilot-field">
          <label for="pilot-move-days">Dự kiến chuyển vào (số ngày nữa)</label>
          <input id="pilot-move-days" class="pilot-input" name="move_in_days" type="number" min="0" max="365" step="1" required value="${moveInDays}">
          <span class="pilot-hint">0 = chuyển ngay, 30 = trong 1 tháng.</span>
        </div>
      </div>

      <div class="pilot-grid-2">
        <div class="pilot-field">
          <label for="pilot-budget-min">Ngân sách tối thiểu (nghìn đồng/tháng)</label>
          <input id="pilot-budget-min" class="pilot-input" name="budget_min" type="number" min="300" max="30000" step="100" required value="${budgetMin}">
          <span class="pilot-hint">Ví dụ: 1500 là 1,5 triệu/tháng.</span>
        </div>
        <div class="pilot-field">
          <label for="pilot-budget-max">Ngân sách tối đa (nghìn đồng/tháng)</label>
          <input id="pilot-budget-max" class="pilot-input" name="budget_max" type="number" min="300" max="30000" step="100" required value="${budgetMax}">
          <span class="pilot-hint">Hiện chọn: ${esc(formatBudget(budgetMin, budgetMax))}.</span>
        </div>
      </div>

      <div class="pilot-grid-2">
        <div class="pilot-field">
          <label for="pilot-gender">Giới tính của bạn</label>
          <select id="pilot-gender" class="pilot-select" name="gender">
            ${["Nam", "Nữ", "Khác", "Không công khai"]
              .map(
                (g) => `<option value="${esc(g)}" ${gender === g ? "selected" : ""}>${esc(g)}</option>`,
              )
              .join("")}
          </select>
        </div>
        <div class="pilot-field">
          <label for="pilot-pref-gender">Mong muốn bạn ở ghép</label>
          <select id="pilot-pref-gender" class="pilot-select" name="preferred_gender">
            ${["Không quan trọng", "Nam", "Nữ", "Khác"]
              .map(
                (g) =>
                  `<option value="${esc(g)}" ${preferredGender === g ? "selected" : ""}>${esc(g)}</option>`,
              )
              .join("")}
          </select>
        </div>
      </div>

      <div class="pilot-divider"></div>
      <h2 class="pilot-section-title">Thói quen và khoảng bạn chấp nhận ở bạn cùng phòng</h2>
      ${HABIT_CATALOG.map((item) => {
        const cur = habits[item.key];
        const [tolMin, tolMax] = tolerances[item.key];
        return `<div class="pilot-habit-box">
          <div class="pilot-field">
            <label for="pilot-h-${item.key}">${esc(item.label)} của bạn</label>
            <select id="pilot-h-${item.key}" class="pilot-select" name="habit_${item.key}">
              ${item.options
                .map(
                  (opt, idx) =>
                    `<option value="${idx + 1}" ${cur === idx + 1 ? "selected" : ""}>${esc(opt)}</option>`,
                )
                .join("")}
            </select>
          </div>
          <div class="pilot-grid-2">
            <div class="pilot-field">
              <label for="pilot-tmin-${item.key}">Chấp nhận từ mức</label>
              <select id="pilot-tmin-${item.key}" class="pilot-select" name="tol_min_${item.key}">
                ${item.options
                  .map(
                    (opt, idx) =>
                      `<option value="${idx + 1}" ${tolMin === idx + 1 ? "selected" : ""}>${esc(opt)}</option>`,
                  )
                  .join("")}
              </select>
            </div>
            <div class="pilot-field">
              <label for="pilot-tmax-${item.key}">Đến mức</label>
              <select id="pilot-tmax-${item.key}" class="pilot-select" name="tol_max_${item.key}">
                ${item.options
                  .map(
                    (opt, idx) =>
                      `<option value="${idx + 1}" ${tolMax === idx + 1 ? "selected" : ""}>${esc(opt)}</option>`,
                  )
                  .join("")}
              </select>
            </div>
          </div>
        </div>`;
      }).join("")}

      <div class="pilot-divider"></div>
      <h2 class="pilot-section-title">Điều kiện bắt buộc</h2>
      <label class="pilot-check">
        <input type="checkbox" name="smoking" ${p?.smoking ? "checked" : ""}>
        <span>Tôi có hút thuốc lá</span>
      </label>
      <label class="pilot-check">
        <input type="checkbox" name="no_smoking" ${p ? (p.no_smoking ? "checked" : "") : "checked"}>
        <span>Tôi không chấp nhận bạn cùng phòng hút thuốc</span>
      </label>
      <label class="pilot-check">
        <input type="checkbox" name="pets" ${p?.pets ? "checked" : ""}>
        <span>Tôi có nuôi thú cưng</span>
      </label>
      <label class="pilot-check">
        <input type="checkbox" name="no_pets" ${p?.no_pets ? "checked" : ""}>
        <span>Tôi không chấp nhận sống cùng thú cưng</span>
      </label>

      <div class="pilot-field">
        <label for="pilot-must-have">Ghi chú điều kiện bắt buộc thêm (không bắt buộc)</label>
        <input id="pilot-must-have" class="pilot-input" name="must_have_note" type="text" maxlength="300" value="${esc(p?.must_have_note ?? "")}" placeholder="Ví dụ: cần chỗ để xe máy, không nấu ăn sau 22 giờ">
      </div>

      <div class="pilot-field">
        <label for="pilot-school">Trường học hoặc nơi làm việc (không bắt buộc)</label>
        <input id="pilot-school" class="pilot-input" name="school" type="text" maxlength="120" value="${esc(p?.school ?? "")}" placeholder="Ví dụ: Học viện Công nghệ Bưu chính Viễn thông (PTIT)">
      </div>

      <div class="pilot-field">
        <label for="pilot-bio">Giới thiệu ngắn về bạn (không bắt buộc)</label>
        <textarea id="pilot-bio" class="pilot-textarea" name="bio" maxlength="500" placeholder="Vài dòng về lịch học, nếp sinh hoạt để người ở ghép dễ hình dung">${esc(p?.bio ?? "")}</textarea>
      </div>

      <div class="pilot-btn-row is-stack">
        <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>
          ${pilotState.busy ? "Đang lưu hồ sơ..." : p ? "Cập nhật hồ sơ thử nghiệm" : "Lưu hồ sơ và xem gợi ý"}
        </button>
        ${
          pilotState.profileComplete
            ? `<button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="switch-tab" data-tab="suggestions">Xem gợi ý phù hợp</button>`
            : ""
        }
      </div>
    </form>
  </section>`;
}

function renderCandidateSummary(c: PilotSuggestionCandidateDto): string {
  const deals: string[] = [];
  if (c.no_smoking) deals.push("Không hút thuốc");
  else if (c.smoking) deals.push("Có hút thuốc");
  if (c.no_pets) deals.push("Không thú cưng");
  else if (c.pets) deals.push("Có nuôi thú cưng");
  if (c.preferred_gender && c.preferred_gender !== "Không quan trọng") {
    deals.push(`Ưu tiên ở cùng: ${c.preferred_gender}`);
  }

  return `<dl class="pilot-meta-list">
      <div class="pilot-meta-item"><dt>Khu vực</dt><dd>${esc(c.area)}</dd></div>
      <div class="pilot-meta-item"><dt>Ngân sách</dt><dd>${esc(formatBudget(c.budget_min, c.budget_max))}</dd></div>
      <div class="pilot-meta-item"><dt>Tình trạng chỗ ở</dt><dd>${esc(HOUSING_LABELS[c.housing_status] ?? c.housing_status)}</dd></div>
      <div class="pilot-meta-item"><dt>Dự kiến chuyển vào</dt><dd>${c.move_in_days === 0 ? "Chuyển ngay" : `Trong khoảng ${c.move_in_days} ngày`}</dd></div>
    </dl>
    <div class="pilot-chip-row">
      ${c.school ? `<span class="pilot-chip">${esc(c.school)}</span>` : ""}
      ${c.gender && c.gender !== "Không công khai" ? `<span class="pilot-chip">${esc(c.gender)}</span>` : ""}
      ${deals.map((d) => `<span class="pilot-chip">${esc(d)}</span>`).join("")}
    </div>
    <div class="pilot-chip-row">
      ${HABIT_CATALOG.map((h) => {
        const val = c.habits[h.key];
        const label = h.options[val - 1] ?? `Mức ${val}`;
        return `<span class="pilot-chip">${esc(h.label)}: ${esc(label.replace(/^\d+\s*·\s*/, ""))}</span>`;
      }).join("")}
    </div>
    ${c.must_have_note ? `<div class="pilot-hint"><strong>Điều kiện bắt buộc:</strong> ${esc(c.must_have_note)}</div>` : ""}
    ${c.bio ? `<p class="pilot-subtitle" style="margin:0">${esc(c.bio)}</p>` : ""}`;
}

function renderSuggestionsStep(): string {
  const sug = pilotState.suggestions;
  const box = pilotState.invitesBox;
  if (!sug) {
    return `<section class="pilot-card"><div class="pilot-loading">Đang tải gợi ý phù hợp...</div></section>`;
  }

  if (sug.match_bucket === "zero") {
    return `<section class="pilot-card">
      <div class="pilot-card-header">
        <h1 class="pilot-title">Hiện chưa có hồ sơ phù hợp (0 hồ sơ)</h1>
        <p class="pilot-subtitle">Nhóm đang đối chiếu thủ công hồ sơ thử nghiệm tại khu vực của bạn. Khi có hồ sơ khớp điều kiện, danh sách gợi ý sẽ xuất hiện tại đây.</p>
      </div>
      <div class="pilot-notice">Hồ sơ của bạn đã được lưu an toàn trong luồng thử nghiệm. Bạn có thể kiểm tra lại lời mời đến hoặc cập nhật lại tiêu chí nếu nhu cầu thay đổi.</div>
      <div class="pilot-btn-row">
        <button type="button" class="pilot-btn pilot-btn-primary" data-pilot-action="refresh">Kiểm tra lại gợi ý</button>
        <button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="switch-tab" data-tab="profile">Xem lại hồ sơ</button>
      </div>
    </section>`;
  }

  const bucketHeading =
    sug.match_bucket === "one"
      ? "Có 1 hồ sơ phù hợp dành cho bạn"
      : `Có ${sug.match_count} hồ sơ phù hợp · Đang hiển thị ${sug.suggestions.length} hồ sơ được nhóm chọn`;

  const bucketSub =
    sug.match_bucket === "one"
      ? "Hiện nhóm tìm thấy 1 lựa chọn phù hợp với điều kiện của bạn. Bạn vẫn có thể xem kỹ hồ sơ và gửi lời mời hoặc bỏ qua."
      : "Bạn có thể cân nhắc các hồ sơ dưới đây và gửi lời mời tới người bạn thấy phù hợp. Email tài khoản chỉ được chia sẻ khi cả hai bên đồng ý.";

  const sentByMatch = new Map(
    (box?.sent ?? []).map((item) => [item.match_id, item]),
  );
  const skipByMatch = new Map(
    (box?.skips ?? []).map((item) => [item.match_id, item]),
  );

  return `<section class="pilot-card">
      <div class="pilot-card-header">
        <h1 class="pilot-title">${esc(bucketHeading)}</h1>
        <p class="pilot-subtitle">${esc(bucketSub)}</p>
      </div>
      ${
        sug.disclosure
          ? `<div class="pilot-notice is-warn"><strong>Công bố minh bạch:</strong> ${esc(sug.disclosure)}</div>`
          : ""
      }
    </section>
    ${sug.suggestions
      .map((item) => {
        const sent = sentByMatch.get(item.match_id);
        const skipped = skipByMatch.get(item.match_id);
        const drawerOpen =
          pilotState.activeDrawer?.matchId === item.match_id
            ? pilotState.activeDrawer.mode
            : null;
        const hasExplanation = Boolean(item.explanation);

        let statusChip = "";
        if (sent) {
          statusChip =
            sent.status === "accepted"
              ? `<span class="pilot-chip is-green">Hai bên đã đồng ý</span>`
              : sent.status === "declined"
                ? `<span class="pilot-chip is-red">Đã bị từ chối</span>`
                : `<span class="pilot-chip is-amber">Đã gửi lời mời · Đang chờ</span>`;
        } else if (skipped) {
          statusChip = `<span class="pilot-chip">Đã bỏ qua</span>`;
        }

        return `<article class="pilot-candidate-card">
          <div class="pilot-candidate-head">
            <h2 class="pilot-candidate-name">${esc(item.candidate.name)}</h2>
            ${statusChip}
          </div>
          ${renderCandidateSummary(item.candidate)}
          ${
            item.explanation
              ? `<div class="pilot-explanation-box">
                  <div class="pilot-explanation-item">
                    <strong>Điểm phù hợp</strong>
                    <p>${esc(item.explanation.fit_points)}</p>
                  </div>
                  <div class="pilot-explanation-item">
                    <strong>Điểm khác biệt cần cân nhắc</strong>
                    <p>${esc(item.explanation.difference_notes)}</p>
                  </div>
                  <div class="pilot-explanation-item">
                    <strong>Câu hỏi gợi ý</strong>
                    <p>${esc(item.explanation.suggested_question)}</p>
                  </div>
                </div>`
              : ""
          }
          ${
            sent
              ? `<div class="pilot-btn-row">
                  <button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="switch-tab" data-tab="invites">Xem trạng thái lời mời</button>
                </div>`
              : skipped
                ? `<div class="pilot-hint">Bạn đã bỏ qua gợi ý này. Thông tin bỏ qua chỉ hiển thị riêng cho bạn.</div>`
                : drawerOpen
                  ? `<form class="pilot-action-drawer" data-pilot-form="${drawerOpen === "invite" ? "send-invite" : "send-skip"}" data-match-id="${esc(item.match_id)}">
                      <div class="pilot-field">
                        <label for="pilot-reason-${esc(item.match_id)}">
                          ${drawerOpen === "invite" ? "Lý do bạn muốn gửi lời mời (không bắt buộc)" : "Lý do bạn bỏ qua gợi ý này (không bắt buộc)"}
                        </label>
                        <textarea id="pilot-reason-${esc(item.match_id)}" class="pilot-textarea" name="reason" maxlength="400" placeholder="${drawerOpen === "invite" ? "Ví dụ: hợp khu vực Hà Đông và ngân sách" : "Ví dụ: giờ giấc ngủ hơi khác nhau"}"></textarea>
                      </div>
                      ${
                        hasExplanation
                          ? `<div class="pilot-field">
                              <span class="pilot-field-label">Bạn thấy phần giải thích tương thích thế nào? (không bắt buộc)</span>
                              ${UNDERSTANDING_OPTIONS.filter((opt) => opt.value !== "not_applicable").map(
                                (opt) => `<label class="pilot-check">
                                  <input type="radio" name="explanation_understanding" value="${opt.value}">
                                  <span>${esc(opt.label)}</span>
                                </label>`,
                              ).join("")}
                            </div>`
                          : ""
                      }
                      <div class="pilot-btn-row">
                        <button type="submit" class="pilot-btn ${drawerOpen === "invite" ? "pilot-btn-primary" : "pilot-btn-outline"}" ${pilotState.busy ? "disabled" : ""}>
                          ${pilotState.busy ? "Đang gửi..." : drawerOpen === "invite" ? "Xác nhận gửi lời mời" : "Xác nhận bỏ qua"}
                        </button>
                        <button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="close-drawer">Hủy</button>
                      </div>
                    </form>`
                  : `<div class="pilot-btn-row">
                      <button type="button" class="pilot-btn pilot-btn-primary" data-pilot-action="open-drawer" data-mode="invite" data-match-id="${esc(item.match_id)}">Gửi lời mời</button>
                      <button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="open-drawer" data-mode="skip" data-match-id="${esc(item.match_id)}">Bỏ qua</button>
                    </div>`
          }
        </article>`;
      })
      .join("")}`;
}

function renderInvitesStep(): string {
  const box = pilotState.invitesBox;
  if (!box) {
    return `<section class="pilot-card"><div class="pilot-loading">Đang tải danh sách lời mời...</div></section>`;
  }

  return `<section class="pilot-card">
      <div class="pilot-card-header">
        <h2 class="pilot-section-title">Lời mời đến (${box.received.length})</h2>
        <p class="pilot-subtitle">Khi bạn chấp nhận một lời mời, email tài khoản của hai bên mới được hiển thị cho đúng cặp đó.</p>
      </div>
      ${
        box.received.length === 0
          ? `<div class="pilot-notice">Chưa có lời mời nào gửi tới bạn.</div>`
          : box.received
              .map((inv) => {
                const statusChip =
                  inv.status === "accepted"
                    ? `<span class="pilot-chip is-green">Đã chấp nhận</span>`
                    : inv.status === "declined"
                      ? `<span class="pilot-chip is-red">Đã từ chối</span>`
                      : `<span class="pilot-chip is-amber">Đang chờ bạn phản hồi</span>`;
                return `<article class="pilot-candidate-card">
                  <div class="pilot-candidate-head">
                    <h3 class="pilot-candidate-name">${esc(inv.sender_name)}</h3>
                    ${statusChip}
                  </div>
                  ${renderCandidateSummary(inv.sender_profile)}
                  ${
                    inv.status === "accepted" && inv.contact_email
                      ? `<div class="pilot-email-reveal">
                          <strong>Email liên hệ đã mở sau khi hai bên đồng ý</strong>
                          <span class="pilot-email-value">${esc(inv.contact_email)}</span>
                        </div>`
                      : ""
                  }
                  ${
                    inv.status === "pending"
                      ? `<form class="pilot-action-drawer" data-pilot-form="respond-invite" data-invite-id="${esc(inv.id)}">
                          <div class="pilot-field">
                            <label for="pilot-resp-${esc(inv.id)}">Ghi chú lý do nếu từ chối (không bắt buộc)</label>
                            <input id="pilot-resp-${esc(inv.id)}" class="pilot-input" name="reason" type="text" maxlength="400" placeholder="Chỉ dùng cho ghi nhận nội bộ, không hiển thị cho người gửi">
                          </div>
                          <div class="pilot-btn-row">
                            <button type="submit" name="decision" value="accept" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>Chấp nhận và chia sẻ email</button>
                            <button type="submit" name="decision" value="decline" class="pilot-btn pilot-btn-outline" ${pilotState.busy ? "disabled" : ""}>Từ chối</button>
                          </div>
                        </form>`
                      : ""
                  }
                </article>`;
              })
              .join("")
      }
    </section>

    <section class="pilot-card">
      <div class="pilot-card-header">
        <h2 class="pilot-section-title">Lời mời bạn đã gửi (${box.sent.length})</h2>
      </div>
      ${
        box.sent.length === 0
          ? `<div class="pilot-notice">Bạn chưa gửi lời mời nào. Hãy mở mục Gợi ý để xem hồ sơ phù hợp.</div>`
          : box.sent
              .map((inv) => {
                const statusChip =
                  inv.status === "accepted"
                    ? `<span class="pilot-chip is-green">Hai bên đã đồng ý</span>`
                    : inv.status === "declined"
                      ? `<span class="pilot-chip is-red">Người nhận đã từ chối</span>`
                      : `<span class="pilot-chip is-amber">Đã gửi · Đang chờ phản hồi</span>`;
                return `<article class="pilot-candidate-card">
                  <div class="pilot-candidate-head">
                    <h3 class="pilot-candidate-name">${esc(inv.recipient_name)} · ${esc(inv.recipient_area)}</h3>
                    ${statusChip}
                  </div>
                  <div class="pilot-hint">Gửi lúc: ${esc(formatDateTime(inv.created))}</div>
                  ${
                    inv.status === "accepted" && inv.contact_email
                      ? `<div class="pilot-email-reveal">
                          <strong>Email liên hệ của ${esc(inv.recipient_name)}</strong>
                          <span class="pilot-email-value">${esc(inv.contact_email)}</span>
                        </div>`
                      : `<div class="pilot-hint">Email tài khoản chỉ hiển thị sau khi ${esc(inv.recipient_name)} chấp nhận lời mời này.</div>`
                  }
                </article>`;
              })
              .join("")
      }
    </section>

    ${
      box.skips.length > 0
        ? `<section class="pilot-card">
            <div class="pilot-card-header">
              <h2 class="pilot-section-title">Gợi ý bạn đã bỏ qua (${box.skips.length})</h2>
              <p class="pilot-subtitle">Danh sách này chỉ hiển thị riêng cho bạn, không tạo lời mời và không gửi thông báo cho người kia.</p>
            </div>
            ${box.skips
              .map(
                (sk) => `<div class="pilot-admin-row">
                  <div><strong>${esc(sk.candidate_name)}</strong> · ${esc(sk.candidate_area)}</div>
                  ${sk.reason ? `<div class="pilot-hint">Lý do bạn ghi: ${esc(sk.reason)}</div>` : ""}
                </div>`,
              )
              .join("")}
          </section>`
        : ""
    }`;
}

export function renderPilotPage(host: PilotHostCallbacks): string {
  const me = host.getMe();
  const isAccepted = pilotState.status?.consent_status === "accepted";
  const pendingReceivedCount = (pilotState.invitesBox?.received ?? []).filter(
    (x) => x.status === "pending",
  ).length;

  let mainBody = "";
  if (pilotState.loading) {
    mainBody = `<section class="pilot-card"><div class="pilot-loading">Đang tải luồng thử nghiệm...</div></section>`;
  } else if (!me || !isAccepted) {
    mainBody = renderStep1Consent(me);
  } else if (!pilotState.profileComplete) {
    mainBody = renderProfileStep();
  } else {
    const tabs = `<nav class="pilot-tabs" aria-label="Điều hướng thử nghiệm">
      <button type="button" class="pilot-tab ${pilotState.subTab === "suggestions" ? "is-active" : ""}" data-pilot-action="switch-tab" data-tab="suggestions">Gợi ý</button>
      <button type="button" class="pilot-tab ${pilotState.subTab === "invites" ? "is-active" : ""}" data-pilot-action="switch-tab" data-tab="invites">Lời mời${pendingReceivedCount > 0 ? ` (${pendingReceivedCount})` : ""}</button>
      <button type="button" class="pilot-tab ${pilotState.subTab === "profile" ? "is-active" : ""}" data-pilot-action="switch-tab" data-tab="profile">Hồ sơ</button>
    </nav>`;

    const content =
      pilotState.subTab === "invites"
        ? renderInvitesStep()
        : pilotState.subTab === "profile"
          ? renderProfileStep()
          : renderSuggestionsStep();

    mainBody = `${tabs}${content}`;
  }

  const withdrawFooter =
    me && isAccepted
      ? `<section class="pilot-card">
          <div class="pilot-card-header">
            <h2 class="pilot-section-title">Quyền riêng tư và rút lại đồng ý</h2>
            <p class="pilot-subtitle">Nếu bạn rút lại đồng ý hiển thị, hệ thống sẽ xóa ngay hồ sơ thử nghiệm và các lời mời thử nghiệm liên quan của bạn.</p>
          </div>
          <div class="pilot-btn-row">
            <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-pilot-action="consent-withdraw" ${pilotState.busy ? "disabled" : ""}>Rút lại đồng ý và xóa hồ sơ thử nghiệm</button>
          </div>
        </section>`
      : "";

  return `<div class="pilot-shell">
    <header class="pilot-topbar">
      <div class="pilot-topbar-inner">
        <div class="pilot-brand">
          <span>RoommateMatch</span>
          <span class="pilot-brand-badge">Thử nghiệm Hà Đông</span>
        </div>
        <div class="pilot-account-bar">
          ${
            me
              ? `<span class="pilot-user-name">${esc(me.user.name)}</span>
                 <button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="logout">Đăng xuất</button>`
              : `<button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="exit-home">Trang chủ</button>`
          }
        </div>
      </div>
    </header>
    <main class="pilot-container">
      ${renderStepper(me)}
      ${pilotState.error ? `<div class="pilot-notice is-error">${esc(pilotState.error)}</div>` : ""}
      ${mainBody}
      ${withdrawFooter}
    </main>
  </div>`;
}

// =========================================================================
// ADMIN PILOT TAB (Strictly zero email exposure)
// =========================================================================

export function renderAdminPilotPanel(): string {
  const tabs: ReadonlyArray<{ id: PilotAdminSubTab; label: string }> = [
    { id: "codes", label: "Mã mời" },
    { id: "profiles", label: `Hồ sơ đủ điều kiện (${pilotState.adminProfiles.length})` },
    { id: "matches", label: `Ghép thủ công (${pilotState.adminMatches.length})` },
    { id: "shortages", label: `Thiếu lựa chọn (${pilotState.adminShortages.length})` },
    { id: "metrics", label: "Chỉ số Pilot" },
  ];

  const tabBar = `<div class="pilot-admin-tabs">
    ${tabs
      .map(
        (t) =>
          `<button type="button" class="pilot-btn pilot-btn-sm ${pilotState.adminSubTab === t.id ? "pilot-btn-primary" : "pilot-btn-outline"}" data-pilot-action="admin-tab" data-tab="${t.id}">${esc(t.label)}</button>`,
      )
      .join("")}
    <button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="admin-refresh">Tải lại dữ liệu Pilot</button>
  </div>`;

  if (pilotState.adminLoading && !pilotState.adminLoaded) {
    return `<section class="panel admin-section pilot-admin-wrap">${tabBar}<div class="pilot-loading">Đang tải dữ liệu thử nghiệm Pilot...</div></section>`;
  }

  let body = "";
  if (pilotState.adminSubTab === "codes") {
    const created = pilotState.adminCreatedCode;
    const createdUrl = created ? `${location.origin}/pilot/${created.code}` : "";
    body = `<div class="pilot-card">
      <div class="pilot-card-header">
        <h3 class="pilot-section-title">Tạo mã mời thử nghiệm mới</h3>
        <p class="pilot-subtitle">Hệ thống chỉ lưu hàm băm SHA-256 trong cơ sở dữ liệu. Liên kết gốc chỉ hiển thị đúng một lần ngay sau khi tạo.</p>
      </div>
      <form class="pilot-form" data-pilot-form="admin-create-code">
        <div class="pilot-field">
          <label for="pilot-admin-code-label">Nhãn đợt mời</label>
          <input id="pilot-admin-code-label" class="pilot-input" name="label" type="text" maxlength="120" placeholder="Ví dụ: Đợt 1 · Sinh viên PTIT Hà Đông">
        </div>
        <div class="pilot-grid-2">
          <div class="pilot-field">
            <label for="pilot-admin-code-area">Khu vực mặc định</label>
            <select id="pilot-admin-code-area" class="pilot-select" name="area">
              ${PILOT_AREAS.map((a) => `<option value="${esc(a)}" ${a === "Hà Đông" ? "selected" : ""}>${esc(a)}</option>`).join("")}
            </select>
          </div>
          <div class="pilot-field">
            <label for="pilot-admin-code-days">Hiệu lực (ngày)</label>
            <input id="pilot-admin-code-days" class="pilot-input" name="expires_in_days" type="number" min="1" max="365" value="30">
          </div>
        </div>
        <div class="pilot-btn-row">
          <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>Tạo liên kết mời</button>
        </div>
      </form>
      ${
        created
          ? `<div class="pilot-code-once">
              <strong>Liên kết mời mới (chỉ hiện một lần, hãy sao chép ngay):</strong>
              <div class="pilot-code-url">${esc(createdUrl)}</div>
              <div class="pilot-hint">Khu vực mặc định: ${esc(created.area)} · Hết hạn: ${esc(formatDateTime(created.expires))}</div>
              <div class="pilot-btn-row">
                <button type="button" class="pilot-btn pilot-btn-primary pilot-btn-sm" data-pilot-action="admin-copy-code">Sao chép liên kết</button>
              </div>
            </div>`
          : ""
      }
    </div>
    <div class="pilot-card">
      <h3 class="pilot-section-title">Người tham gia đã đồng ý hiển thị (${pilotState.adminParticipants.length})</h3>
      <p class="pilot-hint">Danh sách chỉ hiển thị người đang ở trạng thái đồng ý và chưa bị khóa, không hiển thị email tài khoản.</p>
      ${
        pilotState.adminParticipants.length === 0
          ? `<div class="pilot-notice">Chưa có người tham gia nào đồng ý hiển thị.</div>`
          : `<div class="pilot-admin-list">${pilotState.adminParticipants
              .map(
                (pt) => `<div class="pilot-admin-row">
                  <div class="pilot-candidate-head">
                    <strong>${esc(pt.name)}</strong>
                    <span class="pilot-chip ${pt.profile_complete ? "is-green" : "is-amber"}">${pt.profile_complete ? "Đã hoàn tất hồ sơ" : "Chưa hoàn tất hồ sơ"}</span>
                  </div>
                  <div class="pilot-hint">Đợt mời: ${esc(pt.access_code_label || pt.access_code_id)} · Đồng ý lúc: ${esc(formatDateTime(pt.consent_at))}</div>
                </div>`,
              )
              .join("")}</div>`
      }
    </div>`;
  } else if (pilotState.adminSubTab === "profiles") {
    body = `<div class="pilot-card">
      <div class="pilot-card-header">
        <h3 class="pilot-section-title">Hồ sơ Pilot đủ điều kiện đối chiếu (${pilotState.adminProfiles.length})</h3>
        <p class="pilot-subtitle">Chỉ hiển thị hồ sơ đã đồng ý và hoàn tất, không hiển thị email tài khoản.</p>
      </div>
      ${
        pilotState.adminProfiles.length === 0
          ? `<div class="pilot-notice">Chưa có hồ sơ Pilot hoàn tất nào.</div>`
          : `<div class="pilot-admin-list">${pilotState.adminProfiles
              .map(
                (pr) => `<article class="pilot-admin-row">
                  <div class="pilot-candidate-head">
                    <strong>${esc(pr.name)}</strong>
                    <span class="pilot-chip is-green">${esc(pr.area)}</span>
                  </div>
                  <div class="pilot-hint">${esc(HOUSING_LABELS[pr.housing_status])} · ${esc(formatBudget(pr.budget_min, pr.budget_max))} · Chuyển sau ${pr.move_in_days} ngày</div>
                  <div class="pilot-chip-row">
                    ${pr.school ? `<span class="pilot-chip">${esc(pr.school)}</span>` : ""}
                    <span class="pilot-chip">Giới tính: ${esc(pr.gender)} (ưu tiên: ${esc(pr.preferred_gender)})</span>
                    ${pr.no_smoking ? `<span class="pilot-chip">Không hút thuốc</span>` : pr.smoking ? `<span class="pilot-chip">Có hút thuốc</span>` : ""}
                    ${pr.no_pets ? `<span class="pilot-chip">Không thú cưng</span>` : pr.pets ? `<span class="pilot-chip">Có thú cưng</span>` : ""}
                  </div>
                  <div class="pilot-hint">Thói quen: ngủ ${pr.habits.sleep}, dọn ${pr.habits.clean}, khách ${pr.habits.guests}, thú cưng ${pr.habits.pets}</div>
                  ${pr.must_have_note ? `<div class="pilot-hint"><strong>Điều kiện bắt buộc:</strong> ${esc(pr.must_have_note)}</div>` : ""}
                  ${pr.bio ? `<div class="pilot-hint">${esc(pr.bio)}</div>` : ""}
                </article>`,
              )
              .join("")}</div>`
      }
    </div>`;
  } else if (pilotState.adminSubTab === "matches") {
    const editing = pilotState.editingMatchId
      ? pilotState.adminMatches.find((m) => m.id === pilotState.editingMatchId) ?? null
      : null;
    const options = pilotState.adminProfiles
      .map(
        (pr) =>
          `<option value="${esc(pr.user_id)}">${esc(pr.name)} (${esc(pr.area)} · ${esc(formatBudget(pr.budget_min, pr.budget_max))})</option>`,
      )
      .join("");

    body = `<div class="pilot-card">
      <div class="pilot-card-header">
        <h3 class="pilot-section-title">${editing ? "Cập nhật nội dung cặp ghép thủ công" : "Tạo cặp ghép thủ công mới"}</h3>
        <p class="pilot-subtitle">Nhóm tự đối chiếu và soạn giải thích cho bản B; hệ thống không tự ghép hay tự suy luận.</p>
      </div>
      ${
        pilotState.adminProfiles.length < 2 && !editing
          ? `<div class="pilot-notice is-warn">Cần ít nhất 2 hồ sơ Pilot hoàn tất để tạo cặp ghép thủ công.</div>`
          : `<form class="pilot-form" data-pilot-form="admin-save-match">
              ${
                editing
                  ? `<div class="pilot-notice">Đang sửa cặp: <strong>${esc(editing.participant_name)}</strong> → <strong>${esc(editing.candidate_name)}</strong></div>`
                  : `<div class="pilot-grid-2">
                      <div class="pilot-field">
                        <label for="pilot-match-participant">Người nhận gợi ý</label>
                        <select id="pilot-match-participant" class="pilot-select" name="participant_id" required>${options}</select>
                      </div>
                      <div class="pilot-field">
                        <label for="pilot-match-candidate">Hồ sơ ứng viên được gợi ý</label>
                        <select id="pilot-match-candidate" class="pilot-select" name="candidate_id" required>${options}</select>
                      </div>
                    </div>`
              }
              <div class="pilot-btn-row">
                <button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="admin-fill-prd-sample">Điền câu chữ mẫu từ PRD</button>
              </div>
              <div class="pilot-field">
                <label for="pilot-match-fit">Điểm phù hợp (hiển thị ở bản B)</label>
                <textarea id="pilot-match-fit" class="pilot-textarea" name="fit_points" required maxlength="600">${esc(editing?.fit_points ?? "")}</textarea>
              </div>
              <div class="pilot-field">
                <label for="pilot-match-diff">Điểm khác biệt cần cân nhắc (hiển thị ở bản B)</label>
                <textarea id="pilot-match-diff" class="pilot-textarea" name="difference_notes" required maxlength="600">${esc(editing?.difference_notes ?? "")}</textarea>
              </div>
              <div class="pilot-field">
                <label for="pilot-match-question">Câu hỏi gợi ý (hiển thị ở bản B)</label>
                <textarea id="pilot-match-question" class="pilot-textarea" name="suggested_question" required maxlength="400">${esc(editing?.suggested_question ?? "")}</textarea>
              </div>
              <div class="pilot-grid-2">
                <div class="pilot-field">
                  <label for="pilot-match-note">Ghi chú nội bộ quản trị (không hiện cho người dùng)</label>
                  <input id="pilot-match-note" class="pilot-input" name="admin_note" type="text" maxlength="400" value="${esc(editing?.admin_note ?? "")}">
                </div>
                <div class="pilot-field">
                  <label for="pilot-match-order">Thứ tự ưu tiên (1 đến 20)</label>
                  <input id="pilot-match-order" class="pilot-input" name="display_order" type="number" min="1" max="20" value="${editing?.display_order ?? 1}">
                </div>
              </div>
              <div class="pilot-btn-row">
                <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>${editing ? "Lưu cập nhật" : "Tạo cặp ghép"}</button>
                ${editing ? `<button type="button" class="pilot-btn pilot-btn-outline" data-pilot-action="admin-cancel-edit-match">Hủy sửa</button>` : ""}
              </div>
            </form>`
      }
    </div>
    <div class="pilot-card">
      <h3 class="pilot-section-title">Các cặp ghép thủ công đang hiệu lực (${pilotState.adminMatches.length})</h3>
      ${
        pilotState.adminMatches.length === 0
          ? `<div class="pilot-notice">Chưa có cặp ghép thủ công nào.</div>`
          : `<div class="pilot-admin-list">${pilotState.adminMatches
              .map(
                (m) => `<article class="pilot-admin-row">
                  <div class="pilot-candidate-head">
                    <strong>${esc(m.participant_name)} → ${esc(m.candidate_name)}</strong>
                    <span class="pilot-chip">Thứ tự #${m.display_order}</span>
                  </div>
                  <div class="pilot-hint"><strong>Điểm phù hợp:</strong> ${esc(m.fit_points)}</div>
                  <div class="pilot-hint"><strong>Khác biệt:</strong> ${esc(m.difference_notes)}</div>
                  <div class="pilot-hint"><strong>Câu hỏi gợi ý:</strong> ${esc(m.suggested_question)}</div>
                  ${m.admin_note ? `<div class="pilot-hint"><strong>Ghi chú nội bộ:</strong> ${esc(m.admin_note)}</div>` : ""}
                  <div class="pilot-btn-row">
                    <button type="button" class="pilot-btn pilot-btn-outline pilot-btn-sm" data-pilot-action="admin-edit-match" data-id="${esc(m.id)}">Sửa</button>
                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-pilot-action="admin-delete-match" data-id="${esc(m.id)}">Xóa</button>
                  </div>
                </article>`,
              )
              .join("")}</div>`
      }
    </div>`;
  } else if (pilotState.adminSubTab === "shortages") {
    const matchCountByParticipant = new Map<string, number>();
    for (const m of pilotState.adminMatches) {
      matchCountByParticipant.set(
        m.participant_id,
        (matchCountByParticipant.get(m.participant_id) ?? 0) + 1,
      );
    }
    const eligibleShortageTargets = pilotState.adminProfiles.filter(
      (pr) => (matchCountByParticipant.get(pr.user_id) ?? 0) < 2,
    );

    body = `<div class="pilot-card">
      <div class="pilot-card-header">
        <h3 class="pilot-section-title">Ghi nhận lý do thiếu lựa chọn (&lt; 2 hồ sơ phù hợp)</h3>
        <p class="pilot-subtitle">Ghi chú này chỉ lưu nội bộ cho quản trị viên, tuyệt đối không hiển thị cho người tham gia.</p>
      </div>
      ${
        eligibleShortageTargets.length === 0
          ? `<div class="pilot-notice">Hiện không có hồ sơ hoàn tất nào đang có dưới 2 cặp ghép.</div>`
          : `<form class="pilot-form" data-pilot-form="admin-save-shortage">
              <div class="pilot-field">
                <label for="pilot-shortage-user">Người tham gia đang có 0 hoặc 1 cặp ghép</label>
                <select id="pilot-shortage-user" class="pilot-select" name="user_id" required>
                  ${eligibleShortageTargets
                    .map(
                      (pr) =>
                        `<option value="${esc(pr.user_id)}">${esc(pr.name)} · ${esc(pr.area)} (${matchCountByParticipant.get(pr.user_id) ?? 0} cặp)</option>`,
                    )
                    .join("")}
                </select>
              </div>
              <div class="pilot-field">
                <label for="pilot-shortage-reason">Lý do thiếu lựa chọn</label>
                <textarea id="pilot-shortage-reason" class="pilot-textarea" name="reason" required maxlength="400" placeholder="Ví dụ: Ngân sách dưới 1,5 triệu tại Hà Đông hiện chưa có hồ sơ trùng điều kiện"></textarea>
              </div>
              <div class="pilot-btn-row">
                <button type="submit" class="pilot-btn pilot-btn-primary" ${pilotState.busy ? "disabled" : ""}>Lưu ghi chú thiếu lựa chọn</button>
              </div>
            </form>`
      }
    </div>
    <div class="pilot-card">
      <h3 class="pilot-section-title">Danh sách ghi chú thiếu lựa chọn (${pilotState.adminShortages.length})</h3>
      ${
        pilotState.adminShortages.length === 0
          ? `<div class="pilot-notice">Chưa có ghi chú nào.</div>`
          : `<div class="pilot-admin-list">${pilotState.adminShortages
              .map(
                (sr) => `<div class="pilot-admin-row">
                  <div class="pilot-candidate-head">
                    <strong>${esc(sr.name)} · ${esc(sr.area)}</strong>
                    <button type="button" class="pilot-btn pilot-btn-danger pilot-btn-sm" data-pilot-action="admin-delete-shortage" data-id="${esc(sr.user_id)}">Xóa</button>
                  </div>
                  <div class="pilot-hint">${esc(sr.reason)}</div>
                </div>`,
              )
              .join("")}</div>`
      }
    </div>`;
  } else {
    const met = pilotState.adminMetrics;
    if (!met) {
      body = `<div class="pilot-card"><div class="pilot-notice">Chưa có dữ liệu chỉ số.</div></div>`;
    } else {
      body = `<div class="pilot-card">
        <div class="pilot-card-header">
          <h3 class="pilot-section-title">Chỉ số 1 · Tiến trình qua luồng</h3>
          <p class="pilot-hint">Ảnh chụp lúc ${esc(formatDateTime(met.snapshot_at))}. Tách rõ lượt sự kiện khỏi người dùng duy nhất.</p>
        </div>
        <div class="pilot-admin-grid">
          <div class="pilot-stat-tile"><strong>${met.funnel.event_counts.invite_opened_total}</strong><span>Tổng lượt mở liên kết (ẩn danh: ${met.funnel.event_counts.invite_opened_anonymous}, đăng nhập: ${met.funnel.event_counts.invite_opened_authenticated})</span></div>
          <div class="pilot-stat-tile"><strong>${met.funnel.unique_users_by_event.ever_accepted_consent}</strong><span>Người duy nhất từng đồng ý</span></div>
          <div class="pilot-stat-tile"><strong>${met.funnel.unique_users_by_event.first_profile_completed}</strong><span>Người hoàn tất hồ sơ lần đầu</span></div>
          <div class="pilot-stat-tile"><strong>${met.funnel.unique_users_by_event.viewed_suggestions}</strong><span>Người duy nhất đã xem gợi ý</span></div>
          <div class="pilot-stat-tile"><strong>${met.funnel.unique_users_by_event.sent_at_least_one_invite}</strong><span>Người gửi ít nhất 1 lời mời</span></div>
          <div class="pilot-stat-tile"><strong>${met.funnel.current_consent_snapshot.initial_declined} / ${met.funnel.current_consent_snapshot.withdrawn}</strong><span>Từ chối ban đầu / Đã rút đồng ý</span></div>
        </div>
        <div class="pilot-notice is-warn"><strong>Tỷ lệ mở liên kết → đồng ý:</strong> ${esc(met.funnel.uncomputable_rates.open_to_consent.reason)}</div>
        <div class="pilot-table-wrap">
          <table class="pilot-table">
            <thead><tr><th>Bước trên cùng nhóm định danh</th><th>Tử số / Mẫu số</th><th>Tỷ lệ</th></tr></thead>
            <tbody>
              <tr><td>Đồng ý → Hoàn tất hồ sơ lần đầu</td><td>${met.funnel.identified_cohort_rates.accepted_to_profile_completed.numerator} / ${met.funnel.identified_cohort_rates.accepted_to_profile_completed.denominator}</td><td>${esc(formatRate(met.funnel.identified_cohort_rates.accepted_to_profile_completed.rate))}</td></tr>
              <tr><td>Hoàn tất hồ sơ → Xem gợi ý</td><td>${met.funnel.identified_cohort_rates.profile_completed_to_suggestions_viewed.numerator} / ${met.funnel.identified_cohort_rates.profile_completed_to_suggestions_viewed.denominator}</td><td>${esc(formatRate(met.funnel.identified_cohort_rates.profile_completed_to_suggestions_viewed.rate))}</td></tr>
              <tr><td>Xem gợi ý → Gửi ít nhất 1 lời mời</td><td>${met.funnel.identified_cohort_rates.suggestions_viewed_to_invite_sent.numerator} / ${met.funnel.identified_cohort_rates.suggestions_viewed_to_invite_sent.denominator}</td><td>${esc(formatRate(met.funnel.identified_cohort_rates.suggestions_viewed_to_invite_sent.rate))}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="pilot-card">
        <h3 class="pilot-section-title">Chỉ số 2 · Mức đủ hồ sơ phù hợp (${met.match_sufficiency.eligible_completed_profiles} hồ sơ đủ điều kiện)</h3>
        <div class="pilot-admin-grid">
          <div class="pilot-stat-tile"><strong>${met.match_sufficiency.buckets.zero.count}</strong><span>0 hồ sơ phù hợp (${esc(formatRate(met.match_sufficiency.buckets.zero.rate))})</span></div>
          <div class="pilot-stat-tile"><strong>${met.match_sufficiency.buckets.one.count}</strong><span>1 hồ sơ phù hợp (${esc(formatRate(met.match_sufficiency.buckets.one.rate))})</span></div>
          <div class="pilot-stat-tile"><strong>${met.match_sufficiency.buckets.two_or_more.count}</strong><span>Từ 2 hồ sơ phù hợp (${esc(formatRate(met.match_sufficiency.buckets.two_or_more.rate))})</span></div>
          <div class="pilot-stat-tile"><strong>${met.match_sufficiency.shortage_notes.recorded_notes_count} / ${met.match_sufficiency.shortage_notes.insufficient_profiles_total}</strong><span>Hồ sơ thiếu lựa chọn đã ghi lý do</span></div>
        </div>
        <div class="pilot-hint">${esc(met.match_sufficiency.shortage_notes.privacy_note)}</div>
      </div>

      <div class="pilot-card">
        <h3 class="pilot-section-title">Chỉ số 3 · So sánh phiên bản A và B</h3>
        <div class="pilot-hint">Đang loại trừ ${met.ab_comparison.excluded_below_two_matches} người từng gán A/B nhưng hiện có dưới 2 cặp hợp lệ.</div>
        <div class="pilot-table-wrap">
          <table class="pilot-table">
            <thead><tr><th>Phiên bản</th><th>Đã gán (&ge;2 cặp)</th><th>Chưa xem gợi ý</th><th>Mẫu số (đã xem)</th><th>Tử số (đã gửi mời)</th><th>Tỷ lệ gửi lời mời</th></tr></thead>
            <tbody>
              ${(["A", "B"] as const)
                .map((v) => {
                  const row = met.ab_comparison.variants[v];
                  return `<tr><td><strong>Bản ${v}</strong></td><td>${row.assigned_eligible_users}</td><td>${row.assigned_not_yet_viewed}</td><td>${row.viewed_suggestions_users}</td><td>${row.sent_invite_users}</td><td>${esc(formatRate(row.invite_rate))}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
        <div class="pilot-hint">
          Lý do tự do (chỉ đếm số bản ghi): Lời mời có lý do ${met.ab_comparison.feedback_summary.invites.with_sender_reason_count}/${met.ab_comparison.feedback_summary.invites.total_records} · Bỏ qua có lý do ${met.ab_comparison.feedback_summary.skips.with_reason_count}/${met.ab_comparison.feedback_summary.skips.total_records}.
        </div>
        <div class="pilot-table-wrap">
          <table class="pilot-table">
            <thead><tr><th>Mức độ hiểu phần giải thích</th><th>Tổng</th><th>Bản A</th><th>Bản B</th></tr></thead>
            <tbody>
              <tr><td>Rất rõ ràng</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.overall.very_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.A.very_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.B.very_clear}</td></tr>
              <tr><td>Hiểu một phần</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.overall.somewhat_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.A.somewhat_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.B.somewhat_clear}</td></tr>
              <tr><td>Chưa rõ</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.overall.not_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.A.not_clear}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.B.not_clear}</td></tr>
              <tr><td>Không áp dụng</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.overall.not_applicable}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.A.not_applicable}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.B.not_applicable}</td></tr>
              <tr><td>Chưa trả lời</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.overall.not_answered}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.A.not_answered}</td><td>${met.ab_comparison.feedback_summary.explanation_understanding.by_variant.B.not_answered}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="pilot-notice is-warn">${esc(met.ab_comparison.limitations_note)}</div>
      </div>`;
    }
  }

  return `<section class="panel admin-section pilot-admin-wrap">
    ${tabBar}
    ${pilotState.adminError ? `<div class="pilot-notice is-error">${esc(pilotState.adminError)}</div>` : ""}
    ${body}
  </section>`;
}

// =========================================================================
// EVENT HANDLERS
// =========================================================================

export async function handlePilotAction(
  el: HTMLElement,
  host: PilotHostCallbacks,
): Promise<boolean> {
  const action = el.dataset.pilotAction;
  if (!action) return false;

  try {
    if (action === "exit-home") {
      host.exitToHome();
      return true;
    }
    if (action === "logout") {
      resetPilotSessionState();
      await host.logout();
      return true;
    }
    if (action === "auth-mode") {
      pilotState.authMode = el.dataset.mode === "login" ? "login" : "register";
      host.render();
      return true;
    }
    if (action === "switch-tab") {
      const tab = el.dataset.tab;
      if (tab === "suggestions" || tab === "invites" || tab === "profile") {
        pilotState.subTab = tab;
        pilotState.activeDrawer = null;
        pilotState.profileSavedNotice = false;
        if (tab === "suggestions" && !pilotState.suggestions && pilotState.profileComplete) {
          await loadPilotFlow(host);
        } else {
          host.render();
        }
      }
      return true;
    }
    if (action === "refresh") {
      await loadPilotFlow(host);
      return true;
    }
    if (action === "open-drawer") {
      const matchId = el.dataset.matchId ?? "";
      const mode = el.dataset.mode === "skip" ? "skip" : "invite";
      if (matchId) {
        pilotState.activeDrawer = { matchId, mode };
        host.render();
      }
      return true;
    }
    if (action === "close-drawer") {
      pilotState.activeDrawer = null;
      host.render();
      return true;
    }
    if (action === "consent-accept" || action === "consent-decline") {
      if (pilotState.busy) return true;
      pilotState.busy = true;
      pilotState.error = "";
      host.render();
      const consent = action === "consent-accept";
      const payload: Record<string, unknown> = { consent };
      if (pilotState.inviteCode) payload.invite_code = pilotState.inviteCode;
      await host.send<PilotStatusDto>("/pilot/consent", payload, "POST");
      if (consent) {
        pilotState.inviteCode = "";
        host.notify("Đã ghi nhận đồng ý hiển thị hồ sơ thử nghiệm.");
      } else {
        host.notify("Đã ghi nhận lựa chọn không đồng ý.");
      }
      pilotState.busy = false;
      await loadPilotFlow(host);
      return true;
    }
    if (action === "consent-withdraw") {
      if (pilotState.busy) return true;
      if (
        !confirm(
          "Rút lại đồng ý hiển thị? Hồ sơ thử nghiệm và các lời mời thử nghiệm của bạn sẽ bị xóa ngay lập tức.",
        )
      ) {
        return true;
      }
      pilotState.busy = true;
      host.render();
      await host.send<PilotStatusDto>("/pilot/consent", { consent: false }, "POST");
      pilotState.profile = null;
      pilotState.profileComplete = false;
      pilotState.suggestions = null;
      pilotState.invitesBox = null;
      pilotState.activeDrawer = null;
      pilotState.busy = false;
      host.notify("Đã rút lại đồng ý và xóa hồ sơ thử nghiệm.");
      await loadPilotFlow(host);
      return true;
    }

    // Admin actions
    if (action === "admin-tab") {
      const tab = el.dataset.tab as PilotAdminSubTab | undefined;
      if (tab && ["codes", "profiles", "matches", "shortages", "metrics"].includes(tab)) {
        if (tab !== "codes") pilotState.adminCreatedCode = null;
        pilotState.adminSubTab = tab;
        host.render();
      }
      return true;
    }
    if (action === "admin-refresh") {
      await loadAdminPilotData(host);
      return true;
    }
    if (action === "admin-copy-code" && pilotState.adminCreatedCode) {
      const fullUrl = `${location.origin}/pilot/${pilotState.adminCreatedCode.code}`;
      try {
        if (!navigator.clipboard?.writeText) throw new Error("unavailable");
        await navigator.clipboard.writeText(fullUrl);
        host.notify("Đã sao chép liên kết mời.");
      } catch {
        host.notify("Không thể tự sao chép. Vui lòng chọn và sao chép liên kết thủ công.", true);
      }
      return true;
    }
    if (action === "admin-fill-prd-sample") {
      const fit = document.querySelector<HTMLTextAreaElement>("#pilot-match-fit");
      const diff = document.querySelector<HTMLTextAreaElement>("#pilot-match-diff");
      const q = document.querySelector<HTMLTextAreaElement>("#pilot-match-question");
      if (fit) fit.value = PRD_SAMPLE_MATCH.fit_points;
      if (diff) diff.value = PRD_SAMPLE_MATCH.difference_notes;
      if (q) q.value = PRD_SAMPLE_MATCH.suggested_question;
      return true;
    }
    if (action === "admin-edit-match") {
      pilotState.editingMatchId = el.dataset.id ?? "";
      host.render();
      return true;
    }
    if (action === "admin-cancel-edit-match") {
      pilotState.editingMatchId = "";
      host.render();
      return true;
    }
    if (action === "admin-delete-match") {
      const id = el.dataset.id ?? "";
      if (!id || !confirm("Xóa cặp ghép thủ công này?")) return true;
      await host.api(`/admin/pilot/matches/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (pilotState.editingMatchId === id) pilotState.editingMatchId = "";
      host.notify("Đã xóa cặp ghép thủ công.");
      await loadAdminPilotData(host);
      return true;
    }
    if (action === "admin-delete-shortage") {
      const userId = el.dataset.id ?? "";
      if (!userId || !confirm("Xóa ghi chú lý do thiếu lựa chọn này?")) return true;
      await host.api(`/admin/pilot/shortage-reasons/${encodeURIComponent(userId)}`, {
        method: "DELETE",
      });
      host.notify("Đã xóa ghi chú thiếu lựa chọn.");
      await loadAdminPilotData(host);
      return true;
    }
  } catch (err) {
    pilotState.busy = false;
    const msg = err instanceof Error ? err.message : "Thao tác không thành công.";
    host.notify(msg, true);
    host.render();
  }
  return true;
}

export async function handlePilotSubmit(
  form: HTMLFormElement,
  submitter: HTMLElement | null,
  host: PilotHostCallbacks,
): Promise<boolean> {
  const kind = form.dataset.pilotForm;
  if (!kind) return false;

  const fd = new FormData(form);
  const str = (key: string) => String(fd.get(key) ?? "").trim();

  try {
    if (kind === "check-code") {
      const code = str("invite_code");
      if (!code) {
        host.notify("Vui lòng nhập mã mời thử nghiệm.", true);
        return true;
      }
      pilotState.inviteCode = code;
      pilotState.inviteInfo = null;
      pilotState.inviteError = "";
      await loadPilotFlow(host);
      return true;
    }

    if (kind === "auth") {
      if (pilotState.busy) return true;
      const isReg = pilotState.authMode === "register";
      const password = String(fd.get("password") ?? "");
      if (isReg && password !== String(fd.get("confirm_password") ?? "")) {
        host.notify("Mật khẩu xác nhận không khớp.", true);
        return true;
      }
      pilotState.busy = true;
      host.render();
      const payload: Record<string, string> = {
        email: str("email"),
        password,
      };
      if (isReg) {
        payload.name = str("name");
        payload.confirm_password = String(fd.get("confirm_password") ?? "");
      }
      await host.send(isReg ? "/register" : "/login", payload, "POST");
      await host.refreshMe();
      pilotState.busy = false;
      host.notify(isReg ? "Đăng ký thành công." : "Đăng nhập thành công.");
      await loadPilotFlow(host);
      return true;
    }

    if (kind === "profile") {
      if (pilotState.busy) return true;
      const smoking = fd.get("smoking") !== null;
      const noSmoking = fd.get("no_smoking") !== null;
      const pets = fd.get("pets") !== null;
      const noPets = fd.get("no_pets") !== null;
      if (smoking && noSmoking) {
        host.notify("Bạn không thể vừa hút thuốc vừa loại trừ người hút thuốc.", true);
        return true;
      }
      if (pets && noPets) {
        host.notify("Bạn không thể vừa nuôi thú cưng vừa loại trừ thú cưng.", true);
        return true;
      }
      const habits = {} as Record<Habit, number>;
      const tolerances = {} as Record<Habit, [number, number]>;
      for (const h of HABIT_CATALOG) {
        habits[h.key] = Number(str(`habit_${h.key}`));
        const tMin = Number(str(`tol_min_${h.key}`));
        const tMax = Number(str(`tol_max_${h.key}`));
        if (tMin > tMax) {
          host.notify(`Khoảng chấp nhận "${h.label}" cần có mức đầu nhỏ hơn hoặc bằng mức cuối.`, true);
          return true;
        }
        tolerances[h.key] = [tMin, tMax];
      }

      const payload = {
        housing_status: str("housing_status"),
        area: str("area") || "Hà Đông",
        move_in_days: Number(str("move_in_days")),
        budget_min: Number(str("budget_min")),
        budget_max: Number(str("budget_max")),
        gender: str("gender") || "Không công khai",
        preferred_gender: str("preferred_gender") || "Không quan trọng",
        habits,
        tolerances,
        smoking,
        no_smoking: noSmoking,
        pets,
        no_pets: noPets,
        must_have_note: str("must_have_note"),
        school: str("school"),
        bio: str("bio"),
      };

      pilotState.busy = true;
      host.render();
      const saved = await host.send<PilotProfileResponseDto>(
        "/pilot/profile",
        payload,
        "PUT",
      );
      pilotState.profile = saved.profile;
      pilotState.profileComplete = saved.profile_complete;
      pilotState.profileSavedNotice = true;
      pilotState.subTab = "suggestions";
      pilotState.busy = false;
      host.notify("Đã lưu hồ sơ thử nghiệm.");
      await loadPilotFlow(host);
      return true;
    }

    if (kind === "send-invite" || kind === "send-skip") {
      if (pilotState.busy) return true;
      const matchId = form.dataset.matchId ?? "";
      if (!matchId) return true;
      const understanding = str("explanation_understanding");
      const payload: Record<string, unknown> = {
        match_id: matchId,
        reason: str("reason"),
      };
      if (understanding) payload.explanation_understanding = understanding;
      pilotState.busy = true;
      host.render();
      await host.send(
        kind === "send-invite" ? "/pilot/invites" : "/pilot/skips",
        payload,
        "POST",
      );
      pilotState.activeDrawer = null;
      pilotState.invitesBox = await host.api<PilotInvitesBoxDto>("/pilot/invites");
      pilotState.busy = false;
      host.notify(
        kind === "send-invite"
          ? "Đã gửi lời mời thử nghiệm."
          : "Đã bỏ qua gợi ý này.",
      );
      host.render();
      return true;
    }

    if (kind === "respond-invite") {
      if (pilotState.busy) return true;
      const inviteId = form.dataset.inviteId ?? "";
      const decision =
        submitter instanceof HTMLButtonElement ? submitter.value : "";
      if (!inviteId || (decision !== "accept" && decision !== "decline")) {
        return true;
      }
      pilotState.busy = true;
      host.render();
      await host.send(
        `/pilot/invites/${encodeURIComponent(inviteId)}/respond`,
        { decision, reason: str("reason") },
        "POST",
      );
      pilotState.invitesBox = await host.api<PilotInvitesBoxDto>("/pilot/invites");
      pilotState.busy = false;
      host.notify(
        decision === "accept"
          ? "Đã chấp nhận lời mời và mở email liên hệ cho hai bên."
          : "Đã từ chối lời mời.",
      );
      host.render();
      return true;
    }

    if (kind === "admin-create-code") {
      if (pilotState.busy) return true;
      pilotState.busy = true;
      host.render();
      const daysVal = Number(str("expires_in_days") || "30");
      pilotState.adminCreatedCode = await host.send<PilotAdminCreatedCodeDto>(
        "/admin/pilot/codes",
        {
          label: str("label"),
          area: str("area") || "Hà Đông",
          expires_in_days: daysVal,
        },
        "POST",
      );
      pilotState.busy = false;
      host.notify("Đã tạo liên kết mời thử nghiệm.");
      await loadAdminPilotData(host);
      return true;
    }

    if (kind === "admin-save-match") {
      if (pilotState.busy) return true;
      pilotState.busy = true;
      host.render();
      const explanationPayload = {
        fit_points: str("fit_points"),
        difference_notes: str("difference_notes"),
        suggested_question: str("suggested_question"),
        admin_note: str("admin_note"),
        display_order: Number(str("display_order") || "1"),
      };
      if (pilotState.editingMatchId) {
        await host.send(
          `/admin/pilot/matches/${encodeURIComponent(pilotState.editingMatchId)}`,
          explanationPayload,
          "PUT",
        );
        pilotState.editingMatchId = "";
        host.notify("Đã cập nhật cặp ghép thủ công.");
      } else {
        await host.send(
          "/admin/pilot/matches",
          {
            participant_id: str("participant_id"),
            candidate_id: str("candidate_id"),
            ...explanationPayload,
          },
          "POST",
        );
        host.notify("Đã tạo cặp ghép thủ công.");
      }
      pilotState.busy = false;
      await loadAdminPilotData(host);
      return true;
    }

    if (kind === "admin-save-shortage") {
      if (pilotState.busy) return true;
      const userId = str("user_id");
      if (!userId) return true;
      pilotState.busy = true;
      host.render();
      await host.send(
        `/admin/pilot/shortage-reasons/${encodeURIComponent(userId)}`,
        { reason: str("reason") },
        "PUT",
      );
      pilotState.busy = false;
      host.notify("Đã lưu lý do thiếu lựa chọn.");
      await loadAdminPilotData(host);
      return true;
    }
  } catch (err) {
    pilotState.busy = false;
    const msg = err instanceof Error ? err.message : "Yêu cầu không thành công.";
    host.notify(msg, true);
    host.render();
  }
  return true;
}
