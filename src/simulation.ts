import type { Database } from "./queries.js";
import type { Profile } from "./matching.js";
import { HABITS } from "./matching.js";
import { callModel, scrubPII } from "./ai.js";
import { scenarios, type LifestyleAnswers } from "../browser/cohabitation.js";

export interface SimulationItem {
  id: string;
  topic: string;
  situation: string;
  options: string[];
}

export interface SimulationAnswerItem {
  option_idx: number;
  note?: string;
}

export interface SimulationMediationResult {
  agreed: string[];
  differences: Array<{ topic: string; summary: string }>;
  compromises: Array<{ topic: string; proposal: string }>;
}

export interface SimulationRow {
  id: string;
  invite_id: string;
  status: "open" | "completed";
  items: string;
  result: string | null;
  source: "model" | "rules" | null;
  created: number;
}

export interface TopicDeviation {
  topic: string;
  level: "ít" | "vừa" | "nhiều";
}

const HABIT_TOPIC_MAP: Record<string, string> = {
  sleep: "Giờ yên tĩnh",
  clean: "Phân chia việc nhà",
  guests: "Khách qua đêm",
  pets: "Thú cưng",
};

export const FALLBACK_SCENARIOS: Record<string, { situation: string; options: string[] }> = {
  "Giờ yên tĩnh": {
    situation:
      "Bạn cùng phòng thường thức khuya học hoặc làm đồ án đến 1-2h sáng, trong khi bạn cần dậy sớm lúc 6h30 đi học. Tiếng gõ phím và ánh đèn bàn ảnh hưởng đến giấc ngủ.",
    options: [
      "Quy định sau 23h tắt đèn lớn, đeo tai nghe và dùng đèn bàn chống chói",
      "Ai cần thức sau 23h nên ra ngoài khu vực sinh hoạt chung hoặc ban công",
      "Cho phép sinh hoạt bình thường trong phòng nhưng không nghe/gọi điện sau 23h",
    ],
  },
  "Phân chia việc nhà": {
    situation:
      "Sau một tuần thi cử bận rộn, phòng trọ nhiều bụi, rác đầy và bồn rửa còn bát đũa từ tối qua. Cả hai đều có lịch học thêm vào cuối tuần.",
    options: [
      "Phân chia cố định: một người dọn nhà vệ sinh, người kia quét lau nhà và rửa bát",
      "Quy định lịch cố định sáng Chủ nhật hàng tuần cả hai cùng tổng vệ sinh trong 45 phút",
      "Nguyên tắc ai bày ra người đó tự dọn ngay, cuối tuần luân phiên quét dọn nhanh",
    ],
  },
  "Chi phí sinh hoạt": {
    situation:
      "Hóa đơn tiền điện tháng nóng tăng vọt do dùng điều hòa nhiệt độ thấp, trong khi một người đi thực tập cả ngày chỉ về ngủ tối, còn một người học online tại phòng nhiều hơn.",
    options: [
      "Chia đều 50-50 mọi chi phí điện nước và internet để giữ quan hệ vui vẻ, đơn giản",
      "Người ở phòng ban ngày đóng 60% tiền điện, người đi làm cả ngày đóng 40%",
      "Thống nhất chỉ bật điều hòa từ 22h đến 6h sáng hôm sau và giữ ở mức 26-27 độ",
    ],
  },
  "Khách qua đêm": {
    situation:
      "Bạn cùng phòng muốn mời bạn thân từ quê lên chơi và ngủ lại phòng trọ trong 2 đêm cuối tuần. Phòng trọ có diện tích khoảng 20m2 khép kín.",
    options: [
      "Báo trước ít nhất 1-2 ngày và cần sự đồng ý thoải mái của cả hai người",
      "Chỉ cho phép khách ở lại tối đa 1 đêm trong tháng và phụ thu thêm tiền điện nước",
      "Quy định không đón khách qua đêm tại phòng để giữ sự riêng tư và an toàn tối đa",
    ],
  },
  "Đồ dùng cá nhân": {
    situation:
      "Một người mua nồi chiên không dầu và máy sấy tóc để ở khu vực chung. Người kia thỉnh thoảng muốn mượn dùng nấu ăn và sấy tóc.",
    options: [
      "Hỏi ý kiến trước mỗi lần muốn mượn đồ riêng của nhau",
      "Thống nhất danh sách các đồ gia dụng được tự do dùng chung nhưng phải giữ gìn và lau sạch",
      "Dùng chung thoải mái và chia đôi chi phí sửa chữa hoặc mua mới nếu bị hư hỏng",
    ],
  },
  "Thực phẩm và nấu ăn": {
    situation:
      "Tủ lạnh phòng trọ dung tích vừa phải. Cả hai đều muốn tự nấu ăn để tiết kiệm chi phí nhưng hay bị chật chỗ để đồ tươi sống và gia vị.",
    options: [
      "Chia riêng ngăn tủ lạnh, thực phẩm và gia vị của ai người đó tự mua và bảo quản",
      "Góp chung một khoản tiền mua gia vị, gạo, dầu ăn cơ bản; thức ăn tươi mua riêng",
      "Nấu ăn chung và góp tiền ăn hàng tuần để tiết kiệm thời gian và chi phí",
    ],
  },
  "Không gian riêng": {
    situation:
      "Sau một ngày học tập căng thẳng, bạn về phòng chỉ muốn im lặng nghỉ ngơi, trong khi bạn cùng phòng lại hào hứng muốn trò chuyện, chia sẻ chuyện ở trường.",
    options: [
      "Khi một người đeo tai nghe hoặc về giường kéo rèm thì người kia chủ động giữ yên lặng",
      "Nói thẳng một câu nhẹ nhàng 'hôm nay mình hơi mệt, để mai nói chuyện nhé'",
      "Vẫn dành 10-15 phút hỏi thăm nhau rồi sau đó ai làm việc nấy",
    ],
  },
  "Góp ý khi có vấn đề": {
    situation:
      "Một thói quen nhỏ như quên tắt bình nóng lạnh hoặc không vắt kiệt khăn lau lặp lại nhiều lần khiến một người bắt đầu cảm thấy khó chịu.",
    options: [
      "Góp ý trực tiếp nhẹ nhàng ngay tại thời điểm nhận thấy sự việc",
      "Nhắn tin riêng qua mạng để người kia đỡ ngại và dễ tiếp thu",
      "Ghi chú lại để trao đổi trong buổi trò chuyện định kỳ cuối tuần",
    ],
  },
  "Thay đổi kế hoạch chung": {
    situation:
      "Đến lượt trực nhật đổ rác và lau nhà nhưng một người có lịch học bù đột xuất hoặc việc gia đình không thể làm đúng hẹn.",
    options: [
      "Báo trước qua tin nhắn và tự động làm bù vào sáng hôm sau",
      "Nhờ bạn cùng phòng làm giúp lượt này và nhận đổi ca bù vào tuần sau",
      "Linh hoạt xử lý, khi nào rảnh về phòng thì làm, không quá khắt khe",
    ],
  },
  "Thời gian sinh hoạt cùng nhau": {
    situation:
      "Cuối tuần cả hai đều không về quê và ở lại phòng trọ. Hai bạn muốn nhịp sinh hoạt và tương tác chung như thế nào?",
    options: [
      "Ai có việc nấy, tôn trọng tuyệt đối lịch trình cá nhân độc lập",
      "Thỉnh thoảng rủ nhau cùng nấu một bữa cơm cuối tuần hoặc đi dạo gần phòng",
      "Chủ động lên lịch cố định mỗi tháng có ít nhất một buổi ăn chung hoặc đi cà phê",
    ],
  },
  "Thú cưng": {
    situation:
      "Một người rất thích nuôi một chú mèo con trong phòng trọ khép kín, trong khi người kia lo ngại về mùi hôi, lông mèo rụng và tiếng kêu ban đêm.",
    options: [
      "Không nuôi thú cưng trong phòng trọ để đảm bảo vệ sinh và tránh dị ứng",
      "Đồng ý nuôi với điều kiện chủ nuôi dọn khay cát hàng ngày và chịu mọi chi phí vệ sinh",
      "Chỉ nuôi thú cưng nhỏ trong lồng như chuột hamster hoặc nuôi cá cảnh",
    ],
  },
  "Điều hòa & Quạt mùa nóng": {
    situation:
      "Tháng 6 Hà Nội nóng 39°C, giá điện phòng trọ 4.000đ/kWh. Một người muốn bật điều hòa 24°C gần như cả tối và cuối tuần, người kia muốn tiết kiệm chỉ bật 3–4 tiếng khi ngủ.",
    options: [
      "Chốt nhiệt độ 26–27°C kèm quạt, hẹn giờ tắt lúc 4h sáng cho mát đều mà đỡ tốn điện",
      "Bật tự do theo nhu cầu thoải mái nhất và chia đều hóa đơn điện cuối tháng",
      "Ghi ước lượng giờ bật ban ngày: ai ở phòng bật thêm thì bù thêm 15–20% phần điện",
    ],
  },
  "Ánh sáng & Tiếng ồn lúc nghỉ": {
    situation:
      "Trong phòng khép kín 22m2, một người đi ngủ lúc 22h30 vì sáng học ca 1, còn người kia làm đồ án đến 1h sáng có tiếng gõ phím và ánh sáng màn hình.",
    options: [
      "Sau 22h30 tắt đèn trần, chỉ bật đèn bàn hướng xuống bàn và đeo tai nghe kín",
      "Lắp rèm che giường hoặc ra khu vực sinh hoạt chung nếu cần họp nhóm, gọi điện",
      "Sinh hoạt nhẹ trong phòng nhưng tránh gọi thoại và chỉnh độ sáng màn hình thấp",
    ],
  },
  "Người yêu / Bạn thân ghé phòng": {
    situation:
      "Cuối tuần một người muốn rủ người yêu ghé phòng nấu bữa trưa và ngồi chơi đến 21h, trong khi phòng chỉ có một không gian sinh hoạt chung.",
    options: [
      "Không đưa người yêu hoặc bạn khác giới vào phòng, gặp nhau ở ngoài để giữ sự tự nhiên",
      "Được ghé chơi ban ngày nếu báo trước ít nhất 1 ngày và về trước 21h",
      "Cho phép ghé cuối tuần tối đa 2 lần/tháng, giữ ý tứ không gian và không ngủ lại",
    ],
  },
  "Điểm dễ khó chịu nhất về vệ sinh": {
    situation:
      "Cả hai đều tự thấy mình gọn gàng, nhưng người A rất khó chịu khi thấy tóc rụng ở sàn nhà tắm, còn người B lại ám ảnh bát đũa ngâm qua đêm ở bồn rửa.",
    options: [
      "Ghi rõ 2 nguyên tắc bắt buộc: vớt tóc ngay sau khi tắm và rửa bát trong cùng ngày",
      "Mỗi người tự nhận dọn đúng khu vực mình kỹ tính hơn để đỡ phải nhắc nhau",
      "Thống nhất nhắc nhẹ qua tin nhắn ngay khi thấy khó chịu, không giữ trong lòng",
    ],
  },
  "Phong cách chia & nhắc tiền": {
    situation:
      "Tiền nước uống, túi rác, dầu rửa bát thường lặt vặt 30–50k mỗi lần, lại có tháng một người bận nên chuyển tiền điện chậm 4 ngày so với hẹn.",
    options: [
      "Ghi toàn bộ khoản chung vào Góc sống chung và đối chiếu chuyển khoản vào ngày 05 hàng tháng",
      "Chuyển khoản chia ngay trong 24h sau mỗi lần mua để không ai phải ngại nhắc nợ",
      "Lập quỹ chung 150.000đ/người đầu tháng cho đồ tiêu hao; hóa đơn lớn đóng đúng hạn",
    ],
  },
  "Kỳ vọng mối quan hệ ở ghép": {
    situation:
      "Một người muốn cuối tuần rủ nhau nấu lẩu, tâm sự chuyện trường lớp; người kia hướng nội, đi làm về chỉ muốn đeo tai nghe nghỉ ngơi riêng.",
    options: [
      "Giữ quan hệ đồng cư văn minh, tôn trọng tối đa khoảng riêng của mỗi người",
      "Thỉnh thoảng ăn chung hoặc hỏi thăm khi cả hai cùng rảnh, không đặt áp lực phải thân",
      "Chủ động duy trì một bữa cơm chung hoặc buổi nói chuyện ngắn mỗi 2 tuần",
    ],
  },
};

export const FALLBACK_COMPROMISES: Record<string, string> = {
  "Giờ yên tĩnh":
    "Khung giờ yên tĩnh cố định từ 23:00 đến 06:30. Sau 23:00 tắt đèn lớn, bật đèn bàn cá nhân, đeo tai nghe khi nghe nhạc hoặc xem video. Cuộc gọi trên 5 phút vui lòng ra hành lang hoặc ban công.",
  "Phân chia việc nhà":
    "Phân công cụ thể: Người 1 phụ trách khu vực nhà vệ sinh, Người 2 phụ trách bếp và ban công. Rác đổ trước 20:00 hàng ngày. Sáng Chủ nhật hàng tuần cùng dành 30 phút dọn dẹp tổng thể.",
  "Chi phí sinh hoạt":
    "Tiền phòng, internet và nước sinh hoạt chia đều 50/50 thanh toán trước ngày 05 hàng tháng. Tiền điện điều hòa mùa nóng: người dùng ban ngày bù thêm 15% hoặc hẹn giờ tắt trước 04:00 sáng.",
  "Khách qua đêm":
    "Khách đến chơi ban ngày cần báo trước trên nhóm chat ít nhất 4 tiếng. Khách qua đêm tối đa 1 người, không quá 2 đêm/tháng và cần sự đồng thuận trước của cả hai bạn.",
  "Đồ dùng cá nhân":
    "Thống nhất danh sách đồ dùng chung (nồi cơm, ấm nước, máy giặt) và đồ riêng (máy sấy, mỹ phẩm, đồ điện tử). Mượn đồ riêng cần nhắn hỏi trước và vệ sinh sạch sẽ sau khi dùng.",
  "Thực phẩm và nấu ăn":
    "Chia 2 ngăn tủ lạnh riêng biệt. Góp chung quỹ 100.000đ/tháng mua gia vị, dầu ăn, nước mắm, gạo. Đồ tươi sống và đồ ăn vặt tự quản lý riêng.",
  "Không gian riêng":
    "Quy ước tín hiệu tôn trọng không gian riêng: khi một người đeo tai nghe hoặc kéo rèm giường thì không làm phiền trừ việc khẩn cấp. Mỗi tối dành 10 phút hỏi thăm thoải mái.",
  "Góp ý khi có vấn đề":
    "Khi có điều bất tiện, gửi tin nhắn nhẹ nhàng trong ngày hoặc hẹn nói chuyện trực tiếp sau bữa tối. Không để dồn nén quá 2 ngày.",
  "Thay đổi kế hoạch chung":
    "Nếu bận đột xuất cần báo trước ít nhất 3 tiếng trên nhóm chat. Lượt trực nhật dời lại tối đa 24 giờ hoặc đổi ca trực nhật cho tuần kế tiếp.",
  "Thời gian sinh hoạt cùng nhau":
    "Giữ nếp sinh hoạt độc lập hàng ngày, đồng thời duy trì 1 bữa cơm chung hoặc buổi trò chuyện cuối tuần mỗi tháng một lần.",
  "Thú cưng":
    "Tạm thời không nuôi chó mèo thả rông trong phòng trọ dưới 25m2. Nếu muốn nuôi cần cam kết dọn cát 2 lần/ngày và đóng thêm khoản vệ sinh chung.",
  "Điều hòa & Quạt mùa nóng":
    "Mùa nóng thống nhất bật điều hòa từ 22:00 đến 04:00 ở mức 26–27°C kèm quạt. Nếu một bên dùng thêm ban ngày trên 4 tiếng/ngày sẽ phụ thêm 15% hóa đơn điện tháng đó.",
  "Ánh sáng & Tiếng ồn lúc nghỉ":
    "Sau 23:00 tắt đèn trần, chỉ bật đèn bàn nhỏ chiếu hẹp và đeo tai nghe. Mọi cuộc gọi hoặc họp nhóm sau giờ này chuyển ra ban công/hành lang.",
  "Người yêu / Bạn thân ghé phòng":
    "Người yêu hoặc bạn khác giới chỉ ghé chơi ban ngày (09:00–21:00) khi đã báo trước ít nhất 1 ngày và được người ở cùng đồng ý, không lưu trú qua đêm.",
  "Điểm dễ khó chịu nhất về vệ sinh":
    "Thống nhất hai điểm không để tồn: dọn tóc rụng ngay sau khi tắm và rửa bát đũa, buộc kín rác thực phẩm trước 22:00 mỗi tối.",
  "Phong cách chia & nhắc tiền":
    "Ghi mọi khoản chung vào Góc sống chung ngay khi mua, tổng kết cố định vào ngày 05 hàng tháng và chuyển khoản trong 24 giờ sau khi chốt.",
  "Kỳ vọng mối quan hệ ở ghép":
    "Tôn trọng lịch sinh hoạt độc lập ngày thường (đeo tai nghe hoặc kéo rèm là cần yên tĩnh), đồng thời thoải mái ăn chung hoặc trò chuyện khi cả hai cùng rảnh cuối tuần.",
};

export function selectSimulationTopics(
  profileA: Profile | null | undefined,
  profileB: Profile | null | undefined,
  lifestyleA?: LifestyleAnswers | null,
  lifestyleB?: LifestyleAnswers | null,
): TopicDeviation[] {
  const scores = new Map<string, number>();

  // Base scores ensure that if both are identical, top 3 fall back to:
  // 1. Giờ yên tĩnh, 2. Phân chia việc nhà, 3. Chi phí sinh hoạt
  scores.set("Giờ yên tĩnh", 0.03);
  scores.set("Phân chia việc nhà", 0.02);
  scores.set("Chi phí sinh hoạt", 0.01);

  for (const s of scenarios) {
    if (!scores.has(s.topic)) {
      scores.set(s.topic, 0);
    }
  }
  if (!scores.has("Thú cưng")) {
    scores.set("Thú cưng", 0);
  }

  // 1. HABITS deviation
  if (profileA && profileB) {
    for (const key of HABITS) {
      const topic = HABIT_TOPIC_MAP[key];
      if (!topic) continue;
      const hA = profileA.habits[key] ?? 3;
      const hB = profileB.habits[key] ?? 3;
      const tolA = profileA.tolerances[key] ?? [1, 5];
      const tolB = profileB.tolerances[key] ?? [1, 5];

      const diff = Math.abs(hA - hB);
      const outA = Math.max(0, tolB[0] - hA, hA - tolB[1]);
      const outB = Math.max(0, tolA[0] - hB, hB - tolA[1]);
      const habitDev = diff + outA + outB;

      scores.set(topic, (scores.get(topic) ?? 0) + habitDev);
    }
  }

  // 2. lifestyle_answers deviation
  if (lifestyleA && lifestyleB) {
    for (const s of scenarios) {
      const ansA = lifestyleA[s.id];
      const ansB = lifestyleB[s.id];
      if (ansA !== undefined && ansB !== undefined && ansA !== ansB) {
        scores.set(s.topic, (scores.get(s.topic) ?? 0) + 3.0);
      }
    }
  }

  // Sort descending by score
  const sorted = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
  const top3 = sorted.slice(0, 3);

  return top3.map(([topic, score]) => {
    let level: "ít" | "vừa" | "nhiều" = "ít";
    if (score > 3.05) level = "nhiều";
    else if (score > 1.05) level = "vừa";
    return { topic, level };
  });
}

const SCENARIOS_SYSTEM = `Bạn là chuyên gia mô phỏng sinh hoạt phòng trọ sinh viên tại Hà Nội.
Với mỗi chủ đề và mức độ lệch được cung cấp, hãy tạo đúng 1 tình huống thực tế và đúng 3 phương án lựa chọn trung tính.

Quy tắc bắt buộc:
1. Bối cảnh: sinh viên các trường đại học ở trọ/ở ghép tại Hà Nội (phòng trọ khép kín, chung cư mini, nhà trọ).
2. Tình huống (situation): tối đa 300 ký tự, có giờ giấc cụ thể, bối cảnh đời thực sinh viên gần gũi.
3. Phương án (options): đúng 3 phương án cho mỗi tình huống, mỗi phương án tối đa 120 ký tự.
4. Tính trung tính: 3 phương án đều hợp lý từ các quan điểm khác nhau, tuyệt đối không có phương án nào là "đáp án đúng" hay "sai".
5. TUYỆT ĐỐI KHÔNG suy đoán giới tính, độ tuổi, nhân cách, tôn giáo, hay độ an toàn của người dùng.
6. Trả về JSON đúng cấu trúc schema yêu cầu.`;

const SCENARIOS_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING" },
          situation: { type: "STRING" },
          options: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["topic", "situation", "options"],
      },
    },
  },
  required: ["items"],
};

function validateScenarios(data: unknown): SimulationItem[] | null {
  if (!data || typeof data !== "object") return null;
  const items = (data as any).items;
  if (!Array.isArray(items) || items.length === 0) return null;
  const result: SimulationItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || typeof it !== "object") return null;
    if (typeof it.topic !== "string" || !it.topic.trim()) return null;
    if (typeof it.situation !== "string" || !it.situation.trim()) return null;
    if (!Array.isArray(it.options) || it.options.length !== 3) return null;
    for (const opt of it.options) {
      if (typeof opt !== "string" || !opt.trim()) return null;
    }
    result.push({
      id: `sim-${i + 1}`,
      topic: it.topic.trim(),
      situation: it.situation.trim().slice(0, 320),
      options: it.options.map((o: string) => o.trim().slice(0, 130)),
    });
  }
  return result.length >= 3 ? result.slice(0, 3) : null;
}

export function fallbackScenarios(topics: string[]): SimulationItem[] {
  return topics.slice(0, 3).map((topic, i) => {
    const preset = FALLBACK_SCENARIOS[topic] ?? FALLBACK_SCENARIOS["Giờ yên tĩnh"];
    return {
      id: `sim-${i + 1}`,
      topic,
      situation: preset.situation,
      options: [...preset.options],
    };
  });
}

export async function generateScenarios(
  db: Database,
  userId: string,
  topics: TopicDeviation[],
): Promise<{ items: SimulationItem[]; source: "model" | "rules" }> {
  const payload = {
    items: topics.map((t) => ({
      topic: t.topic,
      muc_do_lech: t.level,
    })),
  };

  const modelResult = await callModel<SimulationItem[]>(db, userId, {
    task: "sim-scenarios",
    system: SCENARIOS_SYSTEM,
    payload,
    schema: SCENARIOS_SCHEMA,
    maxOutputTokens: 800,
    validate: validateScenarios,
  });

  if (modelResult) {
    return { items: modelResult.data, source: "model" };
  }

  return {
    items: fallbackScenarios(topics.map((t) => t.topic)),
    source: "rules",
  };
}

const MEDIATE_SYSTEM = `Bạn là chuyên gia tư vấn hòa giải sinh hoạt phòng trọ sinh viên Hà Nội.
Hai bạn sinh viên chuẩn bị ở ghép đã trả lời 3 tình huống giả định và để lại ghi chú cá nhân.

Nhiệm vụ của bạn:
1. Xác định các chủ đề mà hai bạn ĐÃ ĐỒNG Ý hoặc có cùng quan điểm (agreed).
2. Xác định các KHÁC BIỆT cần bàn thêm (differences), tóm tắt ngắn gọn, khách quan góc nhìn của từng người.
3. Đưa ra ĐỀ XUẤT DUNG HÒA (compromises) thật cụ thể và đo được (giờ giấc rõ ràng, tần suất, số tiền cụ thể hoặc cách thức báo trước bằng tin nhắn).

Yêu cầu nghiêm ngặt:
- Giọng văn trung lập, ấm áp, hoàn toàn tôn trọng hai bên, TUYỆT ĐỐI KHÔNG phán xét ai đúng ai sai.
- TUYỆT ĐỐI KHÔNG suy đoán giới tính, tuổi tác, tính cách, hoặc độ an toàn của người dùng.
- Trả về JSON đúng cấu trúc schema yêu cầu.`;

const MEDIATE_SCHEMA = {
  type: "OBJECT",
  properties: {
    agreed: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    differences: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING" },
          summary: { type: "STRING" },
        },
        required: ["topic", "summary"],
      },
    },
    compromises: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING" },
          proposal: { type: "STRING" },
        },
        required: ["topic", "proposal"],
      },
    },
  },
  required: ["agreed", "differences", "compromises"],
};

function validateMediation(data: unknown): SimulationMediationResult | null {
  if (!data || typeof data !== "object") return null;
  const d = data as any;
  if (!Array.isArray(d.agreed) || !Array.isArray(d.differences) || !Array.isArray(d.compromises)) {
    return null;
  }
  const agreed: string[] = d.agreed.filter((x: any) => typeof x === "string" && x.trim());
  const differences: { topic: string; summary: string }[] = [];
  for (const diff of d.differences) {
    if (!diff || typeof diff !== "object") return null;
    if (typeof diff.topic !== "string" || typeof diff.summary !== "string") return null;
    differences.push({ topic: diff.topic.trim(), summary: diff.summary.trim() });
  }
  const compromises: { topic: string; proposal: string }[] = [];
  for (const comp of d.compromises) {
    if (!comp || typeof comp !== "object") return null;
    if (typeof comp.topic !== "string" || typeof comp.proposal !== "string") return null;
    compromises.push({ topic: comp.topic.trim(), proposal: comp.proposal.trim() });
  }
  return { agreed, differences, compromises };
}

export function fallbackMediation(
  items: SimulationItem[],
  ans1: SimulationAnswerItem[],
  ans2: SimulationAnswerItem[],
): SimulationMediationResult {
  const agreed: string[] = [];
  const differences: Array<{ topic: string; summary: string }> = [];
  const compromises: Array<{ topic: string; proposal: string }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const a1 = ans1[i]?.option_idx ?? 0;
    const a2 = ans2[i]?.option_idx ?? 0;
    const opt1 = item.options[a1] ?? "";
    const opt2 = item.options[a2] ?? "";

    if (a1 === a2) {
      agreed.push(item.topic);
      compromises.push({
        topic: item.topic,
        proposal: `Cả hai bạn cùng chọn: "${opt1}". Thống nhất duy trì quy ước này làm nguyên tắc chung ngay từ ngày đầu dọn vào.`,
      });
    } else {
      differences.push({
        topic: item.topic,
        summary: `Người 1 chọn: "${opt1}", trong khi Người 2 chọn: "${opt2}".`,
      });
      const presetComp =
        FALLBACK_COMPROMISES[item.topic] ??
        `Hai bạn nên trao đổi trước khi dọn vào để thống nhất giải pháp cân bằng giữa: "${opt1}" và "${opt2}".`;
      compromises.push({
        topic: item.topic,
        proposal: presetComp,
      });
    }
  }

  return { agreed, differences, compromises };
}

export async function runMediation(
  db: Database,
  userId: string,
  items: SimulationItem[],
  ans1: SimulationAnswerItem[],
  ans2: SimulationAnswerItem[],
): Promise<{ data: SimulationMediationResult; source: "model" | "rules" }> {
  const payload = items.map((item, idx) => ({
    topic: item.topic,
    situation: item.situation,
    nguoi_1: {
      lua_chon: item.options[ans1[idx]?.option_idx ?? 0] ?? "",
      ghi_chu: scrubPII(ans1[idx]?.note ?? "").text,
    },
    nguoi_2: {
      lua_chon: item.options[ans2[idx]?.option_idx ?? 0] ?? "",
      ghi_chu: scrubPII(ans2[idx]?.note ?? "").text,
    },
  }));

  const modelResult = await callModel<SimulationMediationResult>(db, userId, {
    task: "sim-mediate",
    system: MEDIATE_SYSTEM,
    payload,
    schema: MEDIATE_SCHEMA,
    maxOutputTokens: 900,
    validate: validateMediation,
  });

  if (modelResult) {
    return { data: modelResult.data, source: "model" };
  }

  return {
    data: fallbackMediation(items, ans1, ans2),
    source: "rules",
  };
}

export function personalizeSimulation<
  T extends {
    items: SimulationItem[];
    result: SimulationMediationResult | null;
  },
>(simData: T, viewerIsFrom: boolean, otherName: string): T {
  const replaceNames = (text: string): string => {
    if (!text) return text;
    const other = otherName.trim() || 'Bạn cùng phòng';
    let res = text;
    if (viewerIsFrom) {
      res = res
        .replace(/\bNgười 1\b/gu, 'Bạn')
        .replace(/\bngười 1\b/gu, 'bạn')
        .replace(/\bNgười 2\b/gu, other)
        .replace(/\bngười 2\b/gu, other);
    } else {
      res = res
        .replace(/\bNgười 2\b/gu, 'Bạn')
        .replace(/\bngười 2\b/gu, 'bạn')
        .replace(/\bNgười 1\b/gu, other)
        .replace(/\bngười 1\b/gu, other);
    }
    res = res.replace(/(^|[.!?]\s+)(bạn\b)/gu, (_, prefix) => prefix + 'Bạn');
    return res;
  };

  const newItems = simData.items.map((it) => ({
    ...it,
    situation: replaceNames(it.situation),
    options: it.options.map(replaceNames),
  }));

  let newResult: SimulationMediationResult | null = null;
  if (simData.result) {
    newResult = {
      agreed: (simData.result.agreed || []).map(replaceNames),
      differences: (simData.result.differences || []).map((d) => ({
        topic: d.topic,
        summary: replaceNames(d.summary),
      })),
      compromises: (simData.result.compromises || []).map((c) => ({
        topic: c.topic,
        proposal: replaceNames(c.proposal),
      })),
    };
  }

  return {
    ...simData,
    items: newItems,
    result: newResult,
  };
}
