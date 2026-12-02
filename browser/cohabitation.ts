export const scenarios = [
  {
    id: "quiet", topic: "Giờ yên tĩnh",
    prompt: "Người ở cùng cần học hoặc làm việc tại nhà vào buổi tối. Hai bạn sẽ thống nhất về tiếng ồn thế nào?",
    options: ["Có khung giờ yên tĩnh cố định", "Báo trước khi cần yên tĩnh", "Giữ âm lượng vừa phải và nhắc nhau khi cần"],
    discussion: "Hai bạn cần yên tĩnh vào khung giờ nào, và nên gọi điện ở đâu?",
  },
  {
    id: "chores", topic: "Phân chia việc nhà",
    prompt: "Đến cuối tuần, bếp và phòng tắm chung đều cần dọn. Bạn muốn chia việc thế nào?",
    options: ["Luân phiên theo lịch", "Mỗi người phụ trách một nhóm việc", "Phân công theo thời gian rảnh từng tuần"],
    discussion: "Hai bạn muốn chia việc theo lịch, khu vực hay thời gian rảnh?",
  },
  {
    id: "overnight", topic: "Khách qua đêm",
    prompt: "Người ở cùng muốn mời bạn từ xa ngủ lại một đêm. Bạn muốn áp dụng quy ước nào?",
    options: ["Không có khách qua đêm", "Hỏi và chờ cả hai đồng ý", "Báo trước theo quy ước đã thống nhất"],
    discussion: "Khách có thể ở lại qua đêm không, và cần báo trước bao lâu?",
  },
  {
    id: "belongings", topic: "Đồ dùng cá nhân",
    prompt: "Bạn cần dùng một món đồ đặt ở khu vực chung mà người kia mua. Hai bạn nên quy ước thế nào?",
    options: ["Hỏi trước mỗi lần mượn đồ riêng", "Thống nhất danh sách đồ được dùng chung", "Dùng chung phần lớn đồ để ở khu vực chung"],
    discussion: "Món nào dùng chung, món nào cần hỏi trước?",
  },
  {
    id: "food", topic: "Thực phẩm và nấu ăn",
    prompt: "Hai người thường nấu ở nhà. Bạn muốn sắp xếp tiền thực phẩm và tủ lạnh ra sao?",
    options: ["Đồ ăn và chi phí của ai người đó lo", "Chỉ góp chung vài món cơ bản", "Có quỹ thực phẩm chung theo thỏa thuận"],
    discussion: "Hai bạn muốn chia ngăn tủ lạnh và mua đồ ăn chung ra sao?",
  },
  {
    id: "expenses", topic: "Chi phí sinh hoạt",
    prompt: "Cuối tháng có tiền điện, nước và đồ dùng chung. Bạn thích cách theo dõi và thanh toán nào?",
    options: ["Chốt khoản cố định, trả vào ngày đã hẹn", "Ghi từng khoản rồi đối chiếu theo tháng", "Thanh toán từng khoản ngay khi phát sinh"],
    discussion: "Khoản nào chia đều, khoản nào theo mức sử dụng, và thanh toán ngày nào?",
  },
  {
    id: "privacy", topic: "Không gian riêng",
    prompt: "Sau một ngày bận, bạn về nhà và cần nghỉ. Bạn muốn người ở cùng hiểu khoảng riêng của mình thế nào?",
    options: ["Ai về phòng riêng thì mặc định để yên", "Báo nhau khi cần một khoảng riêng", "Thoải mái bắt chuyện, nếu cần nghỉ thì nói sau"],
    discussion: "Hai bạn sẽ báo hiệu khi cần nghỉ hoặc cần khoảng riêng thế nào?",
  },
  {
    id: "feedback", topic: "Góp ý khi có vấn đề",
    prompt: "Một chuyện nhỏ trong nhà lặp lại nhiều lần và làm bạn khó chịu. Bạn dễ mở lời bằng cách nào?",
    options: ["Nói trực tiếp khi cả hai rảnh", "Nhắn trước rồi hẹn nói chuyện", "Dùng một buổi trao đổi định kỳ đã hẹn"],
    discussion: "Khi cần góp ý, hai bạn muốn nói trực tiếp, nhắn trước hay có giờ trao đổi?",
  },
  {
    id: "changes", topic: "Thay đổi kế hoạch chung",
    prompt: "Tuần này bạn phải đổi lịch làm việc nhà đã hẹn. Bạn muốn hai người xử lý thế nào?",
    options: ["Báo sớm và tự dời sang ngày khác", "Nhờ đổi lượt và bù lại sau", "Chốt lại việc cần làm khi cả hai có mặt"],
    discussion: "Khi một người bận đột xuất, nên báo trước và đổi lượt ra sao?",
  },
  {
    id: "shared_time", topic: "Thời gian sinh hoạt cùng nhau",
    prompt: "Một tối cả hai đều ở nhà. Bạn muốn nhịp sinh hoạt chung thường như thế nào?",
    options: ["Ai có lịch riêng thì làm việc của mình", "Thỉnh thoảng ăn hoặc trò chuyện khi tiện", "Chủ động hẹn một vài sinh hoạt chung mỗi tuần"],
    discussion: "Hai bạn thích sinh hoạt độc lập hay muốn có thời gian chung đều đặn?",
  },
] as const;

export type ScenarioId = (typeof scenarios)[number]["id"];
export type LifestyleAnswers = Partial<Record<ScenarioId, number>>;
export type LifestyleComparison = { aligned: number; compared: number; discuss: ScenarioId[] };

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
