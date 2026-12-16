export const scenarioGroups = [
  {
    id: "rhythm",
    title: "Nhịp ngủ, Tiếng ồn và Điều hòa",
    subtitle: "Giờ giấc thức khuya, mức ồn chấp nhận được, nhiệt độ điều hòa và chia tiền điện.",
  },
  {
    id: "space",
    title: "Bếp, Nấu ăn, Nhà vệ sinh và Không gian chung",
    subtitle: "Tần suất nấu ăn, xử lý rác bếp, mùi đồ ăn, vệ sinh WC và chia đồ dùng.",
  },
  {
    id: "boundaries",
    title: "Khách, Thú cưng, Dị ứng và Riêng tư",
    subtitle: "Báo trước khi có khách, giới hạn sức khỏe/dị ứng, thú cưng và mức tương tác.",
  },
  {
    id: "money_conflict",
    title: "Tiền nong và Giao tiếp khi bất đồng",
    subtitle: "Chia hóa đơn sòng phẳng, cách góp ý khi mắc lỗi và xử lý mâu thuẫn.",
  },
] as const;

export type ScenarioGroupId = (typeof scenarioGroups)[number]["id"];

export interface ScenarioDef {
  readonly id: string;
  readonly group: ScenarioGroupId;
  readonly topic: string;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly discussion: string;
  /** True for ordered 4-6 point scales where adjacent answers (diff <= 1) still align well. */
  readonly scale?: boolean;
  /** Optional A-L group code for structured display. */
  readonly code?: string;
}

export const scenarios = [
  // ── A & E & F: Nhịp ngủ, Tiếng ồn & Điều hòa ──────────────────────────────
  {
    id: "late_freq",
    group: "rhythm",
    code: "A",
    topic: "Tần suất thức khuya",
    prompt: "Bạn có thường xuyên thức khuya do học tập, làm việc hoặc giải trí không?",
    options: [
      "Hầu như không",
      "1–2 ngày/tuần",
      "3–4 ngày/tuần",
      "5–6 ngày/tuần",
      "Gần như mỗi ngày",
    ],
    discussion: "Mỗi tuần bạn hay thức khuya mấy buổi và cần giữ yên tĩnh ra sao?",
    scale: true,
  },
  {
    id: "noise_level",
    group: "rhythm",
    code: "E",
    topic: "Mức tiếng ồn bạn tạo ra",
    prompt: "Bạn thường tạo ra tiếng ồn trong phòng ở mức độ nào khi nghe nhạc, xem phim, gọi điện hoặc chơi game?",
    options: [
      "Hầu như không tạo tiếng ồn",
      "Thỉnh thoảng dùng âm thanh ở mức nhỏ",
      "Thường xuyên nghe âm thanh ở mức vừa",
      "Thường xuyên dùng loa ngoài âm lượng lớn",
      "Có hoạt động gây tiếng ồn vào ban đêm",
    ],
    discussion: "Khi nghe nhạc, chơi game hay gọi điện, hai bạn thống nhất đeo tai nghe lúc nào?",
    scale: true,
  },
  {
    id: "noise_cutoff",
    group: "rhythm",
    code: "E",
    topic: "Khung giờ chấp nhận tiếng ồn",
    prompt: "Bạn có thể chấp nhận người ở cùng tạo ra tiếng ồn vào thời điểm nào?",
    options: [
      "Chỉ trong khung giờ ban ngày",
      "Trước 19 giờ",
      "Trước 21 giờ",
      "Trước 22 giờ",
      "Trước 23 giờ",
      "Không quá quan trọng nếu không ảnh hưởng giấc ngủ",
    ],
    discussion: "Từ mấy giờ tối trở đi thì phòng cần chuyển sang chế độ yên tĩnh?",
    scale: true,
  },
  {
    id: "quiet",
    group: "rhythm",
    code: "E",
    topic: "Giờ yên tĩnh",
    prompt: "Người ở cùng cần học hoặc làm việc tại nhà vào buổi tối. Hai bạn sẽ thống nhất về tiếng ồn thế nào?",
    options: [
      "Có khung giờ yên tĩnh cố định",
      "Báo trước khi cần yên tĩnh",
      "Giữ âm lượng vừa phải và nhắc nhau khi cần",
    ],
    discussion: "Hai bạn cần yên tĩnh vào khung giờ nào, và nên gọi điện ở đâu?",
  },
  {
    id: "noise_light",
    group: "rhythm",
    code: "A",
    topic: "Ánh sáng và tiếng ồn lúc nghỉ",
    prompt: "Khi một người đã lên giường ngủ nhưng người kia còn chạy deadline, gõ phím hoặc cần gọi điện...",
    options: [
      "Tắt đèn chính, dùng đèn bàn nhỏ và luôn đeo tai nghe",
      "Ra hành lang, khu chung hoặc quán nếu cần gọi thoại hay bật đèn sáng",
      "Sinh hoạt nhẹ trong phòng được, miễn không bật loa ngoài hay nói to",
    ],
    discussion: "Bạn có dễ mất ngủ vì ánh đèn bàn hay tiếng gõ phím, tiếng nói chuyện không?",
  },
  {
    id: "ac_usage",
    group: "rhythm",
    code: "F",
    topic: "Tần suất dùng điều hòa",
    prompt: "Bạn thường sử dụng điều hòa trong phòng vào khoảng thời gian nào?",
    options: [
      "Hầu như không sử dụng",
      "Chỉ dùng khi thời tiết quá nóng",
      "Sử dụng vào buổi tối",
      "Sử dụng khi ngủ qua đêm",
      "Sử dụng gần như cả ngày",
    ],
    discussion: "Hai bạn bật điều hòa vào những khung giờ nào trong ngày?",
    scale: true,
  },
  {
    id: "ac_sleep_temp",
    group: "rhythm",
    code: "F",
    topic: "Nhiệt độ điều hòa khi ngủ",
    prompt: "Bạn mong muốn nhiệt độ điều hòa khi ngủ ở mức nào?",
    options: [
      "Từ 26°C trở lên",
      "24–25°C",
      "22–23°C",
      "Dưới 22°C",
      "Không có yêu cầu cụ thể",
    ],
    discussion: "Hai bạn hay để điều hòa bao nhiêu độ để ngủ ngon mà không bị lạnh hay nóng quá?",
    scale: true,
  },
  {
    id: "ac_temp",
    group: "rhythm",
    code: "F",
    topic: "Chia tiền điện điều hòa",
    prompt: "Mùa hè nắng 39°C, một người muốn bật điều hòa mát sâu còn người kia ngại tiền điện. Bạn nghiêng về cách nào?",
    options: [
      "Hẹn giờ bật khung ngủ tối, giữ 26–27°C kết hợp quạt",
      "Bật theo nhu cầu thoải mái, cuối tháng chia đều 50/50",
      "Ai ở phòng bật ban ngày nhiều hơn sẽ bù thêm phần chênh tiền điện",
    ],
    discussion: "Hai bạn muốn chia tiền điện mùa nóng thế nào nếu mức dùng khác nhau?",
  },
  {
    id: "privacy",
    group: "rhythm",
    code: "L",
    topic: "Báo hiệu khi cần nghỉ",
    prompt: "Sau một ngày bận, bạn về nhà và cần nghỉ. Bạn muốn người ở cùng hiểu khoảng riêng của mình thế nào?",
    options: [
      "Ai về phòng riêng thì mặc định để yên",
      "Báo nhau khi cần một khoảng riêng",
      "Thoải mái bắt chuyện, nếu cần nghỉ thì nói sau",
    ],
    discussion: "Hai bạn sẽ báo hiệu khi cần nghỉ hoặc cần khoảng riêng thế nào?",
  },

  // ── B & G & H & I & J: Bếp, Nấu ăn, WC, Đồ dùng & Không gian chung ─────────
  {
    id: "cook_freq",
    group: "space",
    code: "H",
    topic: "Tần suất nấu ăn tại phòng",
    prompt: "Bạn thường xuyên nấu ăn tại phòng ở mức độ nào?",
    options: [
      "Hầu như không nấu",
      "1–2 lần/tuần",
      "3–4 lần/tuần",
      "5–6 lần/tuần",
      "Gần như mỗi ngày",
    ],
    discussion: "Hai bạn nấu ăn thường xuyên không và có trùng giờ dùng bếp không?",
    scale: true,
  },
  {
    id: "kitchen_waste",
    group: "space",
    code: "B",
    topic: "Xử lý thức ăn thừa và rác bếp",
    prompt: "Khi sử dụng khu vực bếp chung, bạn thường xử lý thức ăn thừa và rác thực phẩm như thế nào?",
    options: [
      "Dọn và bỏ rác ngay sau khi nấu",
      "Gom lại và xử lý vào cuối ngày",
      "Để đến lần nấu ăn tiếp theo",
      "Thường để người khác hoặc người dọn xử lý",
    ],
    discussion: "Rác thực phẩm và thức ăn thừa sẽ được gom bỏ ngay hay đổ cuối ngày?",
    scale: true,
  },
  {
    id: "food_smell",
    group: "space",
    code: "H",
    topic: "Mức độ chịu mùi thức ăn",
    prompt: "Bạn có cảm thấy khó chịu với mùi thức ăn lưu lại trong phòng không?",
    options: [
      "Rất khó chịu",
      "Khá khó chịu",
      "Bình thường",
      "Ít khi để ý",
      "Không cảm thấy khó chịu",
    ],
    discussion: "Khi nấu món nhiều mùi (chiên rán, mắm, hành tỏi), cần mở cửa/quạt hút ra sao?",
    scale: true,
  },
  {
    id: "wc_clean_habit",
    group: "space",
    code: "J",
    topic: "Thói quen giữ sạch nhà vệ sinh",
    prompt: "Sau khi sử dụng nhà vệ sinh, bạn thường có thói quen dọn dẹp như thế nào?",
    options: [
      "Vệ sinh ngay sau mỗi lần dùng nếu có vết bẩn",
      "Giữ sạch và kiểm tra thường xuyên",
      "Chỉ dọn khi nhận thấy khu vực không sạch",
      "Thường dọn theo lịch chung đã phân công",
      "Không có thói quen vệ sinh thường xuyên",
    ],
    discussion: "Quy ước giữ sạch nhà vệ sinh sau mỗi lần tắm/sử dụng là gì?",
    scale: true,
  },
  {
    id: "wc_clean_freq",
    group: "space",
    code: "J",
    topic: "Tần suất cọ rửa nhà vệ sinh",
    prompt: "Bạn mong muốn nhà vệ sinh chung được vệ sinh với tần suất nào?",
    options: [
      "Hằng ngày",
      "2–3 ngày/lần",
      "Mỗi tuần",
      "Khi nhận thấy cần thiết",
      "Không có yêu cầu cụ thể",
    ],
    discussion: "Hai bạn muốn tổng cọ rửa nhà vệ sinh mấy ngày một lần và chia lịch ra sao?",
    scale: true,
  },
  {
    id: "share_personal",
    group: "space",
    code: "G",
    topic: "Mức độ chia sẻ đồ cá nhân",
    prompt: "Trong sinh hoạt hằng ngày, bạn thường chia sẻ đồ dùng cá nhân với người khác ở mức độ nào?",
    options: [
      "Không sử dụng chung đồ cá nhân",
      "Chỉ chia sẻ những vật dụng được phép",
      "Có thể chia sẻ đồ dùng sinh hoạt thông thường",
      "Thường xuyên chia sẻ đồ dùng với người thân thiết",
    ],
    discussion: "Bạn muốn tách bạch hoàn toàn đồ cá nhân hay chia sẻ một số đồ sinh hoạt cơ bản?",
    scale: true,
  },
  {
    id: "accept_sharing",
    group: "space",
    code: "G",
    topic: "Đồ dùng chấp nhận cho dùng chung",
    prompt: "Bạn chấp nhận người ở cùng sử dụng những đồ vật nào của mình?",
    options: [
      "Không muốn người khác dùng đồ cá nhân",
      "Chỉ đồ dùng chung đã thống nhất",
      "Đồ dùng sinh hoạt thông thường nếu hỏi trước",
      "Có thể dùng hầu hết đồ dùng nếu được đồng ý",
    ],
    discussion: "Những món nào được phép dùng chung và món nào cần hỏi trước mỗi lần mượn?",
    scale: true,
  },
  {
    id: "common_space_freq",
    group: "space",
    code: "I",
    topic: "Tần suất dùng không gian chung",
    prompt: "Trong sinh hoạt tại nhà, bạn thường sử dụng không gian chung (phòng khách, bếp, bàn ăn...) với tần suất nào?",
    options: [
      "Hầu như không sử dụng",
      "Chỉ sử dụng khi cần thiết",
      "Sử dụng vài lần mỗi ngày",
      "Thường xuyên sinh hoạt ở khu chung",
      "Dành phần lớn thời gian ở khu chung",
    ],
    discussion: "Hai bạn có hay học tập hay ngồi lâu ở khu vực chung không?",
    scale: true,
  },
  {
    id: "space_split",
    group: "space",
    code: "I",
    topic: "Phân chia không gian phòng",
    prompt: "Bạn mong muốn phân chia không gian sử dụng như thế nào?",
    options: [
      "Mỗi người có khu vực riêng rõ ràng",
      "Có khu vực riêng và khu vực chung",
      "Hầu hết không gian đều có thể dùng chung",
      "Không có yêu cầu cụ thể",
    ],
    discussion: "Hai bạn muốn chia rạch ròi góc học/để đồ hay bố trí không gian mở linh hoạt?",
    scale: true,
  },
  {
    id: "chores",
    group: "space",
    code: "B",
    topic: "Phân chia việc nhà",
    prompt: "Đến cuối tuần, bếp và phòng tắm chung đều cần dọn. Bạn muốn chia việc thế nào?",
    options: [
      "Luân phiên theo lịch",
      "Mỗi người phụ trách một nhóm việc",
      "Phân công theo thời gian rảnh từng tuần",
    ],
    discussion: "Hai bạn muốn chia việc theo lịch, khu vực hay thời gian rảnh?",
  },
  {
    id: "clean_trigger",
    group: "space",
    code: "J",
    topic: "Điểm dễ khó chịu nhất về vệ sinh",
    prompt: "Nếu một chuyện vệ sinh nhỏ lặp lại nhiều ngày, điều gì dễ làm bạn mất thoải mái nhanh nhất?",
    options: [
      "Tóc rụng, sàn nhà tắm ẩm ướt hoặc bồn rửa chưa xả sạch",
      "Bát đũa ăn xong để qua đêm, mùi đồ ăn và rác đầy chưa đổ",
      "Đồ cá nhân bày ở lối đi chung, bàn chung thiếu gọn gàng",
    ],
    discussion: "Mỗi người nhạy cảm nhất với điểm vệ sinh nào để cùng chú ý tránh chạm nhau?",
  },
  {
    id: "food",
    group: "space",
    code: "H",
    topic: "Thực phẩm và tủ lạnh",
    prompt: "Hai người thường nấu ở nhà. Bạn muốn sắp xếp tiền thực phẩm và tủ lạnh ra sao?",
    options: [
      "Đồ ăn và chi phí của ai người đó lo",
      "Chỉ góp chung vài món cơ bản",
      "Có quỹ thực phẩm chung theo thỏa thuận",
    ],
    discussion: "Hai bạn muốn chia ngăn tủ lạnh và mua đồ ăn chung ra sao?",
  },
  {
    id: "belongings",
    group: "space",
    code: "G",
    topic: "Mượn đồ đặt ở khu chung",
    prompt: "Bạn cần dùng một món đồ đặt ở khu vực chung mà người kia mua. Hai bạn nên quy ước thế nào?",
    options: [
      "Hỏi trước mỗi lần mượn đồ riêng",
      "Thống nhất danh sách đồ được dùng chung",
      "Dùng chung phần lớn đồ để ở khu vực chung",
    ],
    discussion: "Món nào dùng chung, món nào cần hỏi trước?",
  },

  // ── C & D & L: Khách, Dị ứng, Thú cưng & Mức độ riêng tư ───────────────────
  {
    id: "guest_notice",
    group: "boundaries",
    code: "C",
    topic: "Cách báo trước khi có khách",
    prompt: "Khi có khách đến phòng, bạn thường thông báo cho người ở cùng như thế nào?",
    options: [
      "Luôn hỏi ý kiến trước",
      "Thông báo trước vài giờ",
      "Thông báo ngay khi khách chuẩn bị đến",
      "Thường không thông báo nếu chỉ là khách quen",
      "Không có thói quen thông báo",
    ],
    discussion: "Khi có bạn bè hay người quen ghé chơi, hai bạn cần báo trước bao lâu?",
    scale: true,
  },
  {
    id: "overnight",
    group: "boundaries",
    code: "C",
    topic: "Khách qua đêm",
    prompt: "Người ở cùng muốn mời bạn từ xa ngủ lại một đêm. Bạn muốn áp dụng quy ước nào?",
    options: [
      "Không có khách qua đêm",
      "Hỏi và chờ cả hai đồng ý",
      "Báo trước theo quy ước đã thống nhất",
    ],
    discussion: "Khách có thể ở lại qua đêm không, và cần báo trước bao lâu?",
  },
  {
    id: "partner_visit",
    group: "boundaries",
    code: "C",
    topic: "Người yêu / Bạn thân ghé phòng",
    prompt: "Nếu một bên muốn đưa người yêu hoặc bạn thân khác giới ghé phòng chơi hay ăn cơm...",
    options: [
      "Chỉ gặp bên ngoài, không đưa người yêu hay bạn khác giới vào phòng",
      "Có thể ghé chơi ban ngày khi đã báo trước và có mặt cả hai",
      "Thoải mái ghé chơi cuối tuần miễn tôn trọng giờ nghỉ, không ngủ lại",
    ],
    discussion: "Quy ước của bạn về việc đưa người yêu hoặc bạn khác giới vào phòng là gì?",
  },
  {
    id: "allergy_health",
    group: "boundaries",
    code: "D",
    topic: "Dị ứng và giới hạn sức khỏe",
    prompt: "Bạn có gặp tình trạng dị ứng hoặc giới hạn sức khỏe nào cần lưu ý khi sống chung với người khác hoặc thú cưng không?",
    options: [
      "Không có",
      "Dị ứng lông chó, mèo hoặc động vật",
      "Dị ứng bụi, phấn hoa hoặc các tác nhân môi trường",
      "Nhạy cảm với mùi thuốc lá, nước hoa hoặc mùi thức ăn",
      "Có giới hạn khác cần người ở cùng lưu ý",
      "Không muốn chia sẻ thông tin này",
    ],
    discussion: "Có dị ứng lông thú, bụi hay mùi nào hai bạn cần tránh tuyệt đối trong phòng không?",
  },
  {
    id: "pet_attitude",
    group: "boundaries",
    code: "D",
    topic: "Cảm nhận với thú cưng người khác",
    prompt: "Bạn cảm thấy thế nào khi phải sống chung với thú cưng của người khác?",
    options: [
      "Hoàn toàn thoải mái",
      "Thoải mái nếu thú cưng được vệ sinh và chăm sóc tốt",
      "Chấp nhận nếu thú cưng không vào khu vực riêng",
      "Chỉ chấp nhận những loại thú cưng nhất định",
      "Không muốn sống chung với thú cưng",
    ],
    discussion: "Nếu một trong hai nuôi thú cưng, khu vực sinh hoạt và vệ sinh lông/mùi sẽ giữ thế nào?",
    scale: true,
  },
  {
    id: "privacy_need",
    group: "boundaries",
    code: "L",
    topic: "Nhu cầu không gian riêng tư",
    prompt: "Trong sinh hoạt hằng ngày, bạn thường cần không gian riêng tư ở mức độ nào?",
    options: [
      "Thích giao tiếp và sinh hoạt cùng người ở ghép",
      "Thích giao tiếp nhưng vẫn cần thời gian riêng",
      "Cân bằng giữa giao tiếp và riêng tư",
      "Thường thích ở một mình",
      "Rất cần không gian riêng tư, hạn chế tương tác",
    ],
    discussion: "Mỗi người cần bao nhiêu thời gian riêng mỗi ngày để nạp lại năng lượng?",
    scale: true,
  },
  {
    id: "interaction_want",
    group: "boundaries",
    code: "L",
    topic: "Mức độ tương tác mong muốn",
    prompt: "Bạn mong muốn người ở cùng tương tác với mình ở mức độ nào?",
    options: [
      "Thường xuyên trò chuyện, chia sẻ",
      "Có thể trò chuyện khi cả hai cùng thoải mái",
      "Chủ yếu trao đổi những vấn đề sinh hoạt",
      "Chỉ tương tác khi thực sự cần thiết",
    ],
    discussion: "Bạn thích ở ghép kiểu đồng cư độc lập hay thỉnh thoảng ăn cơm, tâm sự?",
    scale: true,
  },
  {
    id: "vibe_expect",
    group: "boundaries",
    code: "L",
    topic: "Kỳ vọng mối quan hệ ở ghép",
    prompt: "Bạn hình dung kiểu quan hệ dễ chịu nhất với bạn cùng phòng là gì?",
    options: [
      "Đồng cư văn minh: lịch sự, sòng phẳng, tôn trọng tối đa đời sống riêng",
      "Thân thiện vừa phải: thỉnh thoảng ăn cơm, hỏi thăm nhưng không ràng buộc",
      "Như bạn thân: hay tâm sự, rủ nhau đi ăn và chia sẻ chuyện học, chuyện làm",
    ],
    discussion: "Bạn muốn ở ghép kiểu độc lập văn minh hay gần gũi, hay chia sẻ như bạn bè?",
  },
  {
    id: "shared_time",
    group: "boundaries",
    code: "I",
    topic: "Thời gian sinh hoạt cùng nhau",
    prompt: "Một tối cả hai đều ở nhà. Bạn muốn nhịp sinh hoạt chung thường như thế nào?",
    options: [
      "Ai có lịch riêng thì làm việc của mình",
      "Thỉnh thoảng ăn hoặc trò chuyện khi tiện",
      "Chủ động hẹn một vài sinh hoạt chung mỗi tuần",
    ],
    discussion: "Hai bạn thích sinh hoạt độc lập hay muốn có thời gian chung đều đặn?",
  },

  // ── K: Giao tiếp, Giải quyết bất đồng & Tiền nong ──────────────────────────
  {
    id: "conflict_react",
    group: "money_conflict",
    code: "K",
    topic: "Phản ứng khi có bất đồng",
    prompt: "Khi có bất đồng với người ở cùng, bạn thường phản ứng như thế nào?",
    options: [
      "Chủ động trao đổi ngay để giải quyết",
      "Chờ cả hai bình tĩnh rồi trao đổi",
      "Thường giữ trong lòng và tự điều chỉnh",
      "Hạn chế tiếp xúc để tránh tranh cãi",
      "Có xu hướng tranh luận trực tiếp",
    ],
    discussion: "Khi có điều chưa vừa ý, hai bạn chọn cách nói ngay hay đợi bình tĩnh rồi trao đổi?",
  },
  {
    id: "feedback_pref",
    group: "money_conflict",
    code: "K",
    topic: "Cách muốn được góp ý khi mắc lỗi",
    prompt: "Bạn mong muốn người ở cùng phản hồi thế nào khi bạn mắc lỗi?",
    options: [
      "Góp ý trực tiếp ngay khi phát hiện",
      "Trao đổi riêng khi cả hai có thời gian",
      "Nhẹ nhàng nhắc nhở",
      "Chỉ góp ý khi vấn đề thực sự nghiêm trọng",
    ],
    discussion: "Cách nhắc nhở nào khiến hai bạn dễ tiếp thu nhất mà không cảm thấy căng thẳng?",
  },
  {
    id: "expenses",
    group: "money_conflict",
    code: "K",
    topic: "Chi phí sinh hoạt",
    prompt: "Cuối tháng có tiền điện, nước và đồ dùng chung. Bạn thích cách theo dõi và thanh toán nào?",
    options: [
      "Chốt khoản cố định, trả vào ngày đã hẹn",
      "Ghi từng khoản rồi đối chiếu theo tháng",
      "Thanh toán từng khoản ngay khi phát sinh",
    ],
    discussion: "Khoản nào chia đều, khoản nào theo mức sử dụng, và thanh toán ngày nào?",
  },
  {
    id: "money_style",
    group: "money_conflict",
    code: "K",
    topic: "Phong cách chia và nhắc tiền",
    prompt: "Với các khoản lặt vặt (nước uống, túi rác, dầu ăn) hoặc khi một người lỡ quên chuyển tiền điện...",
    options: [
      "Ghi rõ từng khoản vào Góc sống chung và chốt gọn vào ngày hẹn mỗi tháng",
      "Chia và chuyển khoản ngay trong ngày phát sinh để không ai phải ngại nhắc",
      "Thay phiên mua đồ nhỏ linh hoạt, chỉ chốt sòng phẳng các hóa đơn lớn",
    ],
    discussion: "Hai bạn thích sòng phẳng từng khoản nhỏ hay gom chốt một lần, và nhắc tiền bằng cách nào cho thoải mái?",
  },
  {
    id: "feedback",
    group: "money_conflict",
    code: "K",
    topic: "Góp ý khi có vấn đề lặp lại",
    prompt: "Một chuyện nhỏ trong nhà lặp lại nhiều lần và làm bạn khó chịu. Bạn dễ mở lời bằng cách nào?",
    options: [
      "Nói trực tiếp khi cả hai rảnh",
      "Nhắn trước rồi hẹn nói chuyện",
      "Dùng một buổi trao đổi định kỳ đã hẹn",
    ],
    discussion: "Khi cần góp ý, hai bạn muốn nói trực tiếp, nhắn trước hay có giờ trao đổi?",
  },
  {
    id: "changes",
    group: "money_conflict",
    code: "K",
    topic: "Thay đổi kế hoạch chung",
    prompt: "Tuần này bạn phải đổi lịch làm việc nhà đã hẹn. Bạn muốn hai người xử lý thế nào?",
    options: [
      "Báo sớm và tự dời sang ngày khác",
      "Nhờ đổi lượt và bù lại sau",
      "Chốt lại việc cần làm khi cả hai có mặt",
    ],
    discussion: "Khi một người bận đột xuất, nên báo trước và đổi lượt ra sao?",
  },
] as const;

export type ScenarioId = (typeof scenarios)[number]["id"];
export type LifestyleAnswers = Partial<Record<ScenarioId, number>>;
export type LifestyleComparison = { aligned: number; compared: number; discuss: ScenarioId[] };
export type ProfileConsistencyWarning = { field: string; message: string };
export type CoreHabitKey = "sleep" | "clean" | "guests" | "pets";

export interface AdaptiveCard {
  id: string;
  groupCode: string;
  sectionTitle: string;
  kind: "basics" | "habit_tolerance" | "scenario" | "review";
  habitKey?: CoreHabitKey;
  scenarioId?: ScenarioId;
  contextNote?: string;
}

export interface AdaptiveFlowInput {
  habits?: Partial<Record<CoreHabitKey, number>>;
  pets?: boolean;
  no_pets?: boolean;
  smoking?: boolean;
  no_smoking?: boolean;
}

/**
 * Xây dựng chuỗi thẻ câu hỏi rẽ nhánh (Adaptive Flow) dựa trên câu trả lời hiện tại
 * của người dùng qua đầy đủ 12 nhóm A–L. Câu sau tự thích nghi ngữ cảnh theo câu trước
 * và lược bỏ các câu không còn phù hợp (ví dụ: không nấu ăn → bỏ xử lý rác bếp;
 * không dùng điều hòa → bỏ nhiệt độ ngủ; dị ứng lông thú → tự áp ranh giới và bỏ câu thú cưng).
 */
export function buildAdaptiveFlow(
  profile: AdaptiveFlowInput,
  lifestyle: LifestyleAnswers,
): AdaptiveCard[] {
  const sleep = profile.habits?.sleep ?? 0;
  const guests = profile.habits?.guests ?? 0;
  const cookFreq = lifestyle.cook_freq ?? 0;
  const acUsage = lifestyle.ac_usage ?? 0;
  const allergy = lifestyle.allergy_health ?? 0;
  const noiseLevel = lifestyle.noise_level ?? 0;
  const wcHabit = lifestyle.wc_clean_habit ?? 0;

  const cards: AdaptiveCard[] = [
    {
      id: "basics",
      groupCode: "0",
      sectionTitle: "Thông tin cơ bản và ngân sách",
      kind: "basics",
    },

    // A. Giờ giấc sinh hoạt
    {
      id: "habit-sleep",
      groupCode: "A",
      sectionTitle: "Nhóm A · Giờ giấc sinh hoạt",
      kind: "habit_tolerance",
      habitKey: "sleep",
    },
  ];

  // Branch A: nếu đi ngủ từ 23h trở đi (hoặc chưa chọn) → hỏi tần suất thức khuya
  if (sleep === 0 || sleep >= 3) {
    cards.push({
      id: "sc-late_freq",
      groupCode: "A",
      sectionTitle: "Nhóm A · Nhịp thức khuya",
      kind: "scenario",
      scenarioId: "late_freq",
      contextNote:
        sleep >= 4
          ? "Bạn thường đi ngủ sau 0 giờ — cho biết tần suất thức khuya để tránh ghép nhầm người quá nhạy giấc."
          : sleep === 3
            ? "Bạn hay ngủ khoảng 23h–0h — nhịp thức khuya trong tuần của bạn thế nào?"
            : undefined,
    });
  }
  cards.push({
    id: "sc-noise_light",
    groupCode: "A",
    sectionTitle: "Nhóm A · Ánh sáng và tiếng ồn lúc ngủ",
    kind: "scenario",
    scenarioId: "noise_light",
    contextNote:
      sleep >= 1 && sleep <= 2
        ? "Vì bạn thuộc nhóm ngủ sớm trước 23h, hãy chốt trước quy ước ánh sáng và tiếng ồn nếu bạn cùng phòng còn thức."
        : sleep >= 4
          ? "Khi bạn còn thức khuya mà bạn cùng phòng đã lên giường, bạn ưu tiên cách xử lý nào?"
          : undefined,
  });

  // E. Tiếng ồn trong sinh hoạt
  cards.push({
    id: "sc-noise_level",
    groupCode: "E",
    sectionTitle: "Nhóm E · Tiếng ồn trong sinh hoạt",
    kind: "scenario",
    scenarioId: "noise_level",
  });
  cards.push({
    id: "sc-noise_cutoff",
    groupCode: "E",
    sectionTitle: "Nhóm E · Khung giờ yên tĩnh",
    kind: "scenario",
    scenarioId: "noise_cutoff",
    contextNote:
      noiseLevel >= 4
        ? "Vì bạn hay dùng âm thanh khá rõ, hãy chốt khung giờ bạn chấp nhận tiếng ồn từ người ở cùng để công bằng cả hai chiều."
        : noiseLevel === 1
          ? "Bạn sinh hoạt rất yên tĩnh — hãy chọn mốc giờ bạn muốn phòng hoàn toàn yên ắng."
          : undefined,
  });

  // H & B. Nấu ăn, Bếp & Mùi thức ăn (liên kết nhánh)
  cards.push({
    id: "sc-cook_freq",
    groupCode: "H",
    sectionTitle: "Nhóm H · Thói quen nấu nướng",
    kind: "scenario",
    scenarioId: "cook_freq",
  });
  cards.push({
    id: "habit-clean",
    groupCode: "B",
    sectionTitle: "Nhóm B · Nhịp dọn dẹp bếp và đồ dùng",
    kind: "habit_tolerance",
    habitKey: "clean",
    contextNote:
      cookFreq === 1
        ? "Dù ít nấu ăn, hãy chọn nhịp dọn cốc chén / đồ ăn mua ngoài và mức gọn gàng bạn mong muốn ở bạn cùng phòng."
        : cookFreq >= 4
          ? "Vì bạn nấu ăn hầu như mỗi ngày, nhịp rửa bát và ranh giới sạch sẽ là yếu tố quyết định khi ở ghép."
          : undefined,
  });
  if (cookFreq === 0 || cookFreq >= 2) {
    cards.push({
      id: "sc-kitchen_waste",
      groupCode: "B",
      sectionTitle: "Nhóm B · Xử lý rác thực phẩm",
      kind: "scenario",
      scenarioId: "kitchen_waste",
      contextNote:
        cookFreq >= 4
          ? "Nấu ăn thường xuyên rất dễ phát sinh mùi nếu để rác bếp qua đêm — bạn thường xử lý thế nào?"
          : undefined,
    });
  }
  cards.push({
    id: "sc-food_smell",
    groupCode: "H",
    sectionTitle: "Nhóm H · Nhạy cảm mùi thức ăn",
    kind: "scenario",
    scenarioId: "food_smell",
    contextNote:
      cookFreq === 1
        ? "Vì bạn hầu như không nấu tại phòng, mức độ chịu mùi khi người ở cùng nấu ăn sẽ rất quan trọng."
        : undefined,
  });

  // J. Nhà vệ sinh
  cards.push({
    id: "sc-wc_clean_habit",
    groupCode: "J",
    sectionTitle: "Nhóm J · Thói quen dùng nhà vệ sinh",
    kind: "scenario",
    scenarioId: "wc_clean_habit",
  });
  cards.push({
    id: "sc-wc_clean_freq",
    groupCode: "J",
    sectionTitle: "Nhóm J · Tần suất cọ rửa WC",
    kind: "scenario",
    scenarioId: "wc_clean_freq",
    contextNote:
      wcHabit >= 3
        ? "Để tránh tình trạng WC để lâu không ai dọn, hãy chọn tần suất vệ sinh định kỳ bạn thấy hợp lý."
        : undefined,
  });

  // F. Điều hòa & Tiền điện
  cards.push({
    id: "sc-ac_usage",
    groupCode: "F",
    sectionTitle: "Nhóm F · Sử dụng điều hòa",
    kind: "scenario",
    scenarioId: "ac_usage",
  });
  if (acUsage === 0 || acUsage >= 2) {
    cards.push({
      id: "sc-ac_sleep_temp",
      groupCode: "F",
      sectionTitle: "Nhóm F · Nhiệt độ điều hòa khi ngủ",
      kind: "scenario",
      scenarioId: "ac_sleep_temp",
      contextNote:
        acUsage >= 4
          ? "Vì bạn thường bật điều hòa khi ngủ qua đêm hoặc cả ngày, chốt nhiệt độ ngủ sẽ tránh lệch pha rất nhiều."
          : undefined,
    });
  }
  cards.push({
    id: "sc-ac_temp",
    groupCode: "F",
    sectionTitle: "Nhóm F · Chia tiền điện mùa nóng",
    kind: "scenario",
    scenarioId: "ac_temp",
    contextNote:
      acUsage === 1
        ? "Bạn ít dùng điều hòa — hãy chọn cách chia tiền điện công bằng nếu người ở cùng bật nhiều vào mùa nóng."
        : undefined,
  });

  // C. Tần suất có khách & Ranh giới
  cards.push({
    id: "habit-guests",
    groupCode: "C",
    sectionTitle: "Nhóm C · Tần suất có khách",
    kind: "habit_tolerance",
    habitKey: "guests",
  });
  if (guests === 0 || guests >= 2) {
    cards.push({
      id: "sc-guest_notice",
      groupCode: "C",
      sectionTitle: "Nhóm C · Thông báo khi có khách",
      kind: "scenario",
      scenarioId: "guest_notice",
      contextNote:
        guests >= 4
          ? "Vì bạn đón khách khá đều mỗi tuần, cách báo trước cho bạn cùng phòng sẽ giúp cả hai luôn thoải mái."
          : undefined,
    });
  }
  cards.push({
    id: "sc-overnight",
    groupCode: "C",
    sectionTitle: "Nhóm C · Khách ngủ qua đêm",
    kind: "scenario",
    scenarioId: "overnight",
    contextNote:
      guests === 1
        ? "Bạn hầu như không mời khách — hãy chốt rõ ranh giới nếu bạn cùng phòng muốn mời người ngủ lại."
        : undefined,
  });
  cards.push({
    id: "sc-partner_visit",
    groupCode: "C",
    sectionTitle: "Nhóm C · Người yêu / Bạn thân ghé phòng",
    kind: "scenario",
    scenarioId: "partner_visit",
  });

  // D. Dị ứng sức khỏe & Thú cưng (hỏi dị ứng trước để tự rẽ nhánh)
  cards.push({
    id: "sc-allergy_health",
    groupCode: "D",
    sectionTitle: "Nhóm D · Dị ứng và giới hạn sức khỏe",
    kind: "scenario",
    scenarioId: "allergy_health",
  });
  cards.push({
    id: "habit-pets",
    groupCode: "D",
    sectionTitle: "Nhóm D · Sinh hoạt với thú cưng",
    kind: "habit_tolerance",
    habitKey: "pets",
    contextNote:
      allergy === 2
        ? "Bạn đã chọn dị ứng lông chó/mèo — hệ thống đã tự gợi ý ranh giới “Không ở cùng thú cưng” giúp bạn."
        : undefined,
  });
  if (allergy !== 2) {
    cards.push({
      id: "sc-pet_attitude",
      groupCode: "D",
      sectionTitle: "Nhóm D · Sống chung với thú cưng người khác",
      kind: "scenario",
      scenarioId: "pet_attitude",
    });
  }

  // G. Đồ dùng cá nhân & Đồ chung
  cards.push({
    id: "sc-share_personal",
    groupCode: "G",
    sectionTitle: "Nhóm G · Chia sẻ đồ dùng cá nhân",
    kind: "scenario",
    scenarioId: "share_personal",
  });
  cards.push({
    id: "sc-accept_sharing",
    groupCode: "G",
    sectionTitle: "Nhóm G · Đồ vật chấp nhận dùng chung",
    kind: "scenario",
    scenarioId: "accept_sharing",
  });

  // I. Không gian chung
  cards.push({
    id: "sc-common_space_freq",
    groupCode: "I",
    sectionTitle: "Nhóm I · Dùng không gian chung",
    kind: "scenario",
    scenarioId: "common_space_freq",
  });
  cards.push({
    id: "sc-space_split",
    groupCode: "I",
    sectionTitle: "Nhóm I · Phân chia không gian",
    kind: "scenario",
    scenarioId: "space_split",
  });

  // K. Giao tiếp, Bất đồng & Tiền nong
  cards.push({
    id: "sc-conflict_react",
    groupCode: "K",
    sectionTitle: "Nhóm K · Cách xử lý khi có bất đồng",
    kind: "scenario",
    scenarioId: "conflict_react",
  });
  cards.push({
    id: "sc-feedback_pref",
    groupCode: "K",
    sectionTitle: "Nhóm K · Cách muốn được góp ý",
    kind: "scenario",
    scenarioId: "feedback_pref",
  });
  cards.push({
    id: "sc-money_style",
    groupCode: "K",
    sectionTitle: "Nhóm K · Phong cách chia và nhắc tiền",
    kind: "scenario",
    scenarioId: "money_style",
  });

  // L. Riêng tư & Tương tác
  cards.push({
    id: "sc-privacy_need",
    groupCode: "L",
    sectionTitle: "Nhóm L · Mức độ riêng tư cá nhân",
    kind: "scenario",
    scenarioId: "privacy_need",
  });
  cards.push({
    id: "sc-interaction_want",
    groupCode: "L",
    sectionTitle: "Nhóm L · Mức độ tương tác mong muốn",
    kind: "scenario",
    scenarioId: "interaction_want",
  });

  // Tổng kết
  cards.push({
    id: "review",
    groupCode: "✓",
    sectionTitle: "Chân dung sống chung và lưu hồ sơ",
    kind: "review",
  });

  return cards;
}

export function compareLifestyle(a: LifestyleAnswers, b: LifestyleAnswers): LifestyleComparison {
  let aligned = 0;
  let compared = 0;
  const discuss: ScenarioId[] = [];
  for (const item of scenarios) {
    const id = item.id;
    const va = a[id];
    const vb = b[id];
    if (va === undefined || vb === undefined) continue;
    compared++;
    const isScale = "scale" in item && item.scale === true;
    // Các thang đo liên tục 4–6 mức cho phép lệch tối đa 1 nấc nhẹ; câu tình huống 3 lựa chọn hoặc danh mục cần trùng khớp.
    const isAligned = isScale ? Math.abs(va - vb) <= 1 : va === vb;
    if (isAligned) aligned++;
    else discuss.push(id);
  }
  return { aligned, compared, discuss };
}

export function checkProfileConsistency(input: {
  bio?: string;
  budget_max?: number;
  pets?: boolean;
  no_pets?: boolean;
  smoking?: boolean;
  no_smoking?: boolean;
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

  if ((lifestyle?.ac_temp === 2 || (lifestyle?.ac_usage ?? 0) >= 4) && typeof input.budget_max === "number" && input.budget_max <= 1500) {
    warnings.push({
      field: "lifestyle.ac_temp",
      message: "Điện trọ Hà Nội mùa hè thường 3.800–4.200đ/kWh. Với ngân sách dưới 1,5tr/tháng, nhớ trao đổi rõ cách chia điện điều hòa trước khi chốt phòng.",
    });
  }

  if (lifestyle?.overnight === 1 && lifestyle?.partner_visit === 3) {
    warnings.push({
      field: "lifestyle.partner_visit",
      message: "Bạn chọn “Không có khách qua đêm” nhưng lại chọn “Thoải mái ghé chơi cuối tuần” ở mục bạn thân và người yêu — xem lại cho đồng nhất nhé.",
    });
  } else if (guests === 1 && lifestyle?.partner_visit === 3) {
    warnings.push({
      field: "lifestyle.partner_visit",
      message: "Mục Khách tới phòng đang chọn “Hầu như không mời”, nhưng mục bạn thân và người yêu lại khá thoải mái — cân nhắc chốt rõ ranh giới để tránh lệch kỳ vọng.",
    });
  }

  // Các kiểm tra chéo từ bộ câu hỏi chuyên sâu A–L
  if (typeof sleep === "number" && sleep <= 2 && (lifestyle?.late_freq ?? 0) >= 4) {
    warnings.push({
      field: "lifestyle.late_freq",
      message: "Bạn chọn giờ ngủ trước 23h nhưng lại chọn thức khuya 5–7 ngày/tuần — kiểm tra lại cho sát thực tế nhé.",
    });
  }

  if (lifestyle?.allergy_health === 2 && (input.pets === true || (input.tolerances?.pets?.[1] ?? 0) >= 4)) {
    warnings.push({
      field: "lifestyle.allergy_health",
      message: "Bạn khai dị ứng lông động vật nhưng ranh giới thú cưng vẫn đang cho phép ở cùng thú cưng — nên bật “Không ở cùng thú cưng” để lọc an toàn.",
    });
  }

  if (lifestyle?.allergy_health === 4 && input.smoking === true) {
    warnings.push({
      field: "lifestyle.allergy_health",
      message: "Bạn chọn nhạy cảm với khói thuốc/mùi nhưng mục “Tôi có hút thuốc” vẫn đang bật — kiểm tra lại nhé.",
    });
  }

  if ((lifestyle?.noise_level ?? 0) >= 4 && (lifestyle?.noise_cutoff ?? 6) <= 3) {
    warnings.push({
      field: "lifestyle.noise_level",
      message: "Bạn hay dùng loa lớn/gây ồn ban đêm nhưng chỉ chấp nhận người ở cùng tạo tiếng ồn trước 21h — nên trao đổi kỹ quy ước tai nghe.",
    });
  }

  return warnings;
}
