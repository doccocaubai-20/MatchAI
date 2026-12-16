export const scenarioGroups = [
  {
    id: "rhythm",
    title: "Nhịp sinh hoạt & Cảm giác phòng",
    subtitle: "Ánh sáng, tiếng ồn, điều hòa và khoảng lặng trong không gian 18–25 m².",
  },
  {
    id: "space",
    title: "Vệ sinh & Không gian chung",
    subtitle: "Cách chia việc và những điểm nhạy cảm dễ gây bức bối nếu lặp lại.",
  },
  {
    id: "boundaries",
    title: "Khách & Ranh giới quan hệ",
    subtitle: "Khách qua đêm, người yêu ghé phòng và mức độ thân thiết mong muốn.",
  },
  {
    id: "money_conflict",
    title: "Tiền nong & Cách góp ý",
    subtitle: "Chia hóa đơn, nhắc tiền nhẹ nhàng và xử lý bất đồng trước khi dồn nén.",
  },
] as const;

export type ScenarioGroupId = (typeof scenarioGroups)[number]["id"];

export const scenarios = [
  {
    id: "quiet", group: "rhythm", topic: "Giờ yên tĩnh",
    prompt: "Người ở cùng cần học hoặc làm việc tại nhà vào buổi tối. Hai bạn sẽ thống nhất về tiếng ồn thế nào?",
    options: ["Có khung giờ yên tĩnh cố định", "Báo trước khi cần yên tĩnh", "Giữ âm lượng vừa phải và nhắc nhau khi cần"],
    discussion: "Hai bạn cần yên tĩnh vào khung giờ nào, và nên gọi điện ở đâu?",
  },
  {
    id: "noise_light", group: "rhythm", topic: "Ánh sáng & Tiếng ồn lúc nghỉ",
    prompt: "Khi một người đã lên giường ngủ nhưng người kia còn chạy deadline, gõ phím hoặc cần gọi điện...",
    options: [
      "Tắt đèn chính, dùng đèn bàn nhỏ và luôn đeo tai nghe",
      "Ra hành lang, khu chung hoặc quán nếu cần gọi thoại hay bật đèn sáng",
      "Sinh hoạt nhẹ trong phòng được, miễn không bật loa ngoài hay nói to",
    ],
    discussion: "Bạn có dễ mất ngủ vì ánh đèn bàn hay tiếng gõ phím, tiếng nói chuyện không?",
  },
  {
    id: "ac_temp", group: "rhythm", topic: "Điều hòa & Quạt mùa nóng",
    prompt: "Mùa hè nắng 39°C, một người muốn bật điều hòa mát sâu còn người kia ngại tiền điện. Bạn nghiêng về cách nào?",
    options: [
      "Hẹn giờ bật khung ngủ tối, giữ 26–27°C kết hợp quạt",
      "Bật theo nhu cầu thoải mái, cuối tháng chia đều 50/50",
      "Ai ở phòng bật ban ngày nhiều hơn sẽ bù thêm phần chênh tiền điện",
    ],
    discussion: "Hai bạn hay để điều hòa mấy độ và muốn chia tiền điện mùa nóng thế nào?",
  },
  {
    id: "privacy", group: "rhythm", topic: "Không gian riêng",
    prompt: "Sau một ngày bận, bạn về nhà và cần nghỉ. Bạn muốn người ở cùng hiểu khoảng riêng của mình thế nào?",
    options: ["Ai về phòng riêng thì mặc định để yên", "Báo nhau khi cần một khoảng riêng", "Thoải mái bắt chuyện, nếu cần nghỉ thì nói sau"],
    discussion: "Hai bạn sẽ báo hiệu khi cần nghỉ hoặc cần khoảng riêng thế nào?",
  },
  {
    id: "chores", group: "space", topic: "Phân chia việc nhà",
    prompt: "Đến cuối tuần, bếp và phòng tắm chung đều cần dọn. Bạn muốn chia việc thế nào?",
    options: ["Luân phiên theo lịch", "Mỗi người phụ trách một nhóm việc", "Phân công theo thời gian rảnh từng tuần"],
    discussion: "Hai bạn muốn chia việc theo lịch, khu vực hay thời gian rảnh?",
  },
  {
    id: "clean_trigger", group: "space", topic: "Điểm dễ khó chịu nhất về vệ sinh",
    prompt: "Nếu một chuyện vệ sinh nhỏ lặp lại nhiều ngày, điều gì dễ làm bạn mất thoải mái nhanh nhất?",
    options: [
      "Tóc rụng, sàn nhà tắm ẩm ướt hoặc bồn rửa chưa xả sạch",
      "Bát đũa ăn xong để qua đêm, mùi đồ ăn và rác đầy chưa đổ",
      "Đồ cá nhân bày ở lối đi chung, bàn chung thiếu gọn gàng",
    ],
    discussion: "Mỗi người nhạy cảm nhất với điểm vệ sinh nào để cùng chú ý tránh chạm nhau?",
  },
  {
    id: "food", group: "space", topic: "Thực phẩm và nấu ăn",
    prompt: "Hai người thường nấu ở nhà. Bạn muốn sắp xếp tiền thực phẩm và tủ lạnh ra sao?",
    options: ["Đồ ăn và chi phí của ai người đó lo", "Chỉ góp chung vài món cơ bản", "Có quỹ thực phẩm chung theo thỏa thuận"],
    discussion: "Hai bạn muốn chia ngăn tủ lạnh và mua đồ ăn chung ra sao?",
  },
  {
    id: "belongings", group: "space", topic: "Đồ dùng cá nhân",
    prompt: "Bạn cần dùng một món đồ đặt ở khu vực chung mà người kia mua. Hai bạn nên quy ước thế nào?",
    options: ["Hỏi trước mỗi lần mượn đồ riêng", "Thống nhất danh sách đồ được dùng chung", "Dùng chung phần lớn đồ để ở khu vực chung"],
    discussion: "Món nào dùng chung, món nào cần hỏi trước?",
  },
  {
    id: "overnight", group: "boundaries", topic: "Khách qua đêm",
    prompt: "Người ở cùng muốn mời bạn từ xa ngủ lại một đêm. Bạn muốn áp dụng quy ước nào?",
    options: ["Không có khách qua đêm", "Hỏi và chờ cả hai đồng ý", "Báo trước theo quy ước đã thống nhất"],
    discussion: "Khách có thể ở lại qua đêm không, và cần báo trước bao lâu?",
  },
  {
    id: "partner_visit", group: "boundaries", topic: "Người yêu / Bạn thân ghé phòng",
    prompt: "Nếu một bên muốn đưa người yêu hoặc bạn thân khác giới ghé phòng chơi hay ăn cơm...",
    options: [
      "Chỉ gặp bên ngoài, không đưa người yêu hay bạn khác giới vào phòng",
      "Có thể ghé chơi ban ngày khi đã báo trước và có mặt cả hai",
      "Thoải mái ghé chơi cuối tuần miễn tôn trọng giờ nghỉ, không ngủ lại",
    ],
    discussion: "Quy ước của bạn về việc đưa người yêu hoặc bạn khác giới vào phòng là gì?",
  },
  {
    id: "vibe_expect", group: "boundaries", topic: "Kỳ vọng mối quan hệ ở ghép",
    prompt: "Bạn hình dung kiểu quan hệ dễ chịu nhất với bạn cùng phòng là gì?",
    options: [
      "Đồng cư văn minh: lịch sự, sòng phẳng, tôn trọng tối đa đời sống riêng",
      "Thân thiện vừa phải: thỉnh thoảng ăn cơm, hỏi thăm nhưng không ràng buộc",
      "Như bạn thân: hay tâm sự, rủ nhau đi ăn và chia sẻ chuyện học, chuyện làm",
    ],
    discussion: "Bạn muốn ở ghép kiểu độc lập văn minh hay gần gũi, hay chia sẻ như bạn bè?",
  },
  {
    id: "shared_time", group: "boundaries", topic: "Thời gian sinh hoạt cùng nhau",
    prompt: "Một tối cả hai đều ở nhà. Bạn muốn nhịp sinh hoạt chung thường như thế nào?",
    options: ["Ai có lịch riêng thì làm việc của mình", "Thỉnh thoảng ăn hoặc trò chuyện khi tiện", "Chủ động hẹn một vài sinh hoạt chung mỗi tuần"],
    discussion: "Hai bạn thích sinh hoạt độc lập hay muốn có thời gian chung đều đặn?",
  },
  {
    id: "expenses", group: "money_conflict", topic: "Chi phí sinh hoạt",
    prompt: "Cuối tháng có tiền điện, nước và đồ dùng chung. Bạn thích cách theo dõi và thanh toán nào?",
    options: ["Chốt khoản cố định, trả vào ngày đã hẹn", "Ghi từng khoản rồi đối chiếu theo tháng", "Thanh toán từng khoản ngay khi phát sinh"],
    discussion: "Khoản nào chia đều, khoản nào theo mức sử dụng, và thanh toán ngày nào?",
  },
  {
    id: "money_style", group: "money_conflict", topic: "Phong cách chia & nhắc tiền",
    prompt: "Với các khoản lặt vặt (nước uống, túi rác, dầu ăn) hoặc khi một người lỡ quên chuyển tiền điện...",
    options: [
      "Ghi rõ từng khoản vào Góc sống chung và chốt gọn vào ngày hẹn mỗi tháng",
      "Chia và chuyển khoản ngay trong ngày phát sinh để không ai phải ngại nhắc",
      "Thay phiên mua đồ nhỏ linh hoạt, chỉ chốt sòng phẳng các hóa đơn lớn",
    ],
    discussion: "Hai bạn thích sòng phẳng từng khoản nhỏ hay gom chốt một lần, và nhắc tiền bằng cách nào cho thoải mái?",
  },
  {
    id: "feedback", group: "money_conflict", topic: "Góp ý khi có vấn đề",
    prompt: "Một chuyện nhỏ trong nhà lặp lại nhiều lần và làm bạn khó chịu. Bạn dễ mở lời bằng cách nào?",
    options: ["Nói trực tiếp khi cả hai rảnh", "Nhắn trước rồi hẹn nói chuyện", "Dùng một buổi trao đổi định kỳ đã hẹn"],
    discussion: "Khi cần góp ý, hai bạn muốn nói trực tiếp, nhắn trước hay có giờ trao đổi?",
  },
  {
    id: "changes", group: "money_conflict", topic: "Thay đổi kế hoạch chung",
    prompt: "Tuần này bạn phải đổi lịch làm việc nhà đã hẹn. Bạn muốn hai người xử lý thế nào?",
    options: ["Báo sớm và tự dời sang ngày khác", "Nhờ đổi lượt và bù lại sau", "Chốt lại việc cần làm khi cả hai có mặt"],
    discussion: "Khi một người bận đột xuất, nên báo trước và đổi lượt ra sao?",
  },
] as const;

export type ScenarioId = (typeof scenarios)[number]["id"];
export type LifestyleAnswers = Partial<Record<ScenarioId, number>>;
export type LifestyleComparison = { aligned: number; compared: number; discuss: ScenarioId[] };
export type ProfileConsistencyWarning = { field: string; message: string };

export function compareLifestyle(a: LifestyleAnswers, b: LifestyleAnswers): LifestyleComparison {
  let aligned = 0;
  let compared = 0;
  const discuss: ScenarioId[] = [];
  for (const { id } of scenarios) {
    if (a[id] === undefined || b[id] === undefined) continue;
    compared++;
    if (a[id] === b[id]) aligned++;
    else discuss.push(id);
  }
  return { aligned, compared, discuss };
}

export function checkProfileConsistency(input: {
  bio?: string;
  budget_max?: number;
  pets?: boolean;
  habits?: { sleep?: number; clean?: number; guests?: number; pets?: number };
  tolerances?: {
    sleep?: [number, number];
    clean?: [number, number];
    guests?: [number, number];
    pets?: [number, number];
  };
}, lifestyle?: LifestyleAnswers): ProfileConsistencyWarning[] {
  const warnings: ProfileConsistencyWarning[] = [];
  const bio = (input.bio ?? "").toLowerCase();
  const sleep = input.habits?.sleep;
  const guests = input.habits?.guests;

  if (bio) {
    const mentionsLate = /(?:thức\s*khuya|cú\s*đêm|sau\s*1h|2h\s*sáng|chơi\s*game\s*đêm|đồ\s*án\s*khuya)/i.test(bio);
    const mentionsEarly = /(?:ngủ\s*sớm|trước\s*22h|dậy\s*sớm\s*đi\s*chạy)/i.test(bio);
    if (mentionsLate && typeof sleep === "number" && sleep <= 2) {
      warnings.push({
        field: "habits.sleep",
        message: "Phần giới thiệu có nhắc chuyện thức khuya, nhưng mục Giờ ngủ đang chọn trước 23h — xem lại để ghép đỡ lệch nhịp nhé.",
      });
    } else if (mentionsEarly && typeof sleep === "number" && sleep >= 4) {
      warnings.push({
        field: "habits.sleep",
        message: "Phần giới thiệu ghi bạn ngủ sớm, nhưng mục Giờ ngủ đang chọn sau 0h — kiểm tra lại cho khớp nhé.",
      });
    }

    const mentionsOwnPet = /(?:có\s*nuôi|đang\s*nuôi|nuôi\s*(?:1|một|hai)?\s*(?:bé|em|con)\s*(?:mèo|chó))/i.test(bio);
    if (mentionsOwnPet && input.pets === false) {
      warnings.push({
        field: "pets",
        message: "Phần giới thiệu nhắc bạn đang nuôi thú cưng nhưng ô “Tôi đang nuôi thú cưng” chưa được tick.",
      });
    }

    const mentionsNoGuests = /(?:không\s*dẫn\s*bạn|không\s*tiếp\s*khách|hạn\s*chế\s*người\s*lạ)/i.test(bio);
    if (mentionsNoGuests && typeof guests === "number" && guests >= 4) {
      warnings.push({
        field: "habits.guests",
        message: "Giới thiệu ghi hạn chế khách nhưng mục Tần suất có khách đang ở mức khá thường xuyên.",
      });
    }
  }

  if (input.tolerances) {
    const keys = ["sleep", "clean", "guests", "pets"] as const;
    const allSingle = keys.every((k) => {
      const pair = input.tolerances?.[k];
      return Array.isArray(pair) && pair[0] === pair[1];
    });
    if (allSingle) {
      warnings.push({
        field: "tolerances",
        message: "Bạn đang đặt ranh giới chỉ đúng 1 mức ở cả 4 thói quen. Nếu thấy ít gợi ý, hãy nới thêm 1 nấc ở tiêu chí bạn linh hoạt hơn.",
      });
    }
  }

  if (lifestyle?.ac_temp === 2 && typeof input.budget_max === "number" && input.budget_max <= 1500) {
    warnings.push({
      field: "lifestyle.ac_temp",
      message: "Điện trọ Hà Nội mùa hè thường 3.800–4.200đ/kWh. Với ngân sách dưới 1,5tr/tháng, nhớ trao đổi rõ cách chia điện điều hòa trước khi chốt phòng.",
    });
  }

  if (lifestyle?.overnight === 1 && lifestyle?.partner_visit === 3) {
    warnings.push({
      field: "lifestyle.partner_visit",
      message: "Bạn chọn “Không có khách qua đêm” nhưng lại chọn “Thoải mái ghé chơi cuối tuần / qua đêm nếu báo trước” ở mục bạn thân & người yêu — xem lại cho đồng nhất nhé.",
    });
  } else if (guests === 1 && lifestyle?.partner_visit === 3) {
    warnings.push({
      field: "lifestyle.partner_visit",
      message: "Mục Khách tới phòng đang chọn “Hầu như không đón khách”, nhưng mục bạn thân & người yêu lại khá thoải mái — cân nhắc chốt rõ ranh giới để tránh lệch kỳ vọng.",
    });
  }

  return warnings;
}
