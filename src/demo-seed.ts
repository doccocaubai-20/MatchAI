import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { caseFold } from "unicode-case-folding";
import {
  makeCode,
  now,
  uid,
  type Connection,
} from "./db.js";
import { localQueries, type Database, type Queries } from "./queries.js";
import { PASSWORD_OPTIONS, strongPassword } from "./server.js";
import type { Ratings, Tolerances } from "./matching.js";
import { catalogKey } from "../browser/profile-catalog.js";

export function isDemoAllowed(): boolean {
  return (
    process.env.DEMO_MODE === "1" || process.env.ROOMMATE_ENV === "development"
  );
}

export function generateRandomPassword(length = 14): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const numbers = "23456789";
  const all = letters + numbers;
  const bytes = randomBytes(length);
  let pwd = "";
  pwd += letters[bytes[0] % letters.length];
  pwd += letters[bytes[1] % letters.length];
  pwd += numbers[bytes[2] % numbers.length];
  pwd += numbers[bytes[3] % numbers.length];
  for (let i = 4; i < length; i++) {
    pwd += all[bytes[i] % all.length];
  }
  const shuffled = pwd
    .split("")
    .sort(() => Math.random() - 0.5)
    .join("");
  if (!strongPassword(shuffled)) return generateRandomPassword(length);
  return shuffled;
}

interface DemoProfileDef {
  name: string;
  email: string;
  age: number;
  school: string;
  area: string;
  budget_min: number;
  budget_max: number;
  move_days: number;
  bio: string;
  gender: string;
  preferred_gender: string;
  habits: Ratings;
  tolerances: Tolerances;
  weights: Ratings;
  smoking: boolean;
  no_smoking: boolean;
  pets: boolean;
  no_pets: boolean;
  lifestyle?: Record<string, number>;
}

const DEMO_USERS_30: DemoProfileDef[] = [
  // 1-6: Nhóm PTIT (Hà Đông)
  {
    name: "[Demo] Nguyễn Hoàng Nam",
    email: "demo-user-01@roommate.test",
    age: 20,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2800,
    move_days: 30,
    bio: "K22 PTIT ngành CNTT. Tính tình thoải mái, sạch sẽ, tối hay thức khuya code nhưng đeo tai nghe k làm phiền ai. Cần tìm bạn ở ghép khu Mộ Lao quanh trường.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 5, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [3, 5], clean: [3, 5], guests: [1, 3], pets: [1, 3] },
    weights: { sleep: 4, clean: 4, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 2, belongings: 1, food: 1, expenses: 2 },
  },
  {
    name: "[Demo] Trần Thị Mai",
    email: "demo-user-02@roommate.test",
    age: 19,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2200,
    move_days: 15,
    bio: "Sinh viên năm 2 Bưu chính khoa ĐPT. Ngủ sớm dậy sớm, thích yên tĩnh để học bài. Tìm bạn nữ ngoan ngoãn chia sẻ phòng khu Văn Quán.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 1, clean: 5, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 2], clean: [4, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 5, clean: 5, guests: 4, pets: 3 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 1, expenses: 1 },
  },
  {
    name: "[Demo] Lê Tuấn Anh",
    email: "demo-user-03@roommate.test",
    age: 21,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 3000,
    move_days: 30,
    bio: "K21 Bưu chính, thích xem bóng đá cuối tuần, hay nấu ăn tại phòng. Có nuôi 1 bé mèo lông ngắn rất ngoan và quấn người.",
    gender: "Nam",
    preferred_gender: "Không quan trọng",
    habits: { sleep: 4, clean: 3, guests: 3, pets: 5 },
    tolerances: { sleep: [2, 5], clean: [2, 5], guests: [1, 4], pets: [3, 5] },
    weights: { sleep: 3, clean: 3, guests: 3, pets: 5 },
    smoking: false,
    no_smoking: true,
    pets: true,
    no_pets: false,
    lifestyle: { quiet: 2, chores: 2, overnight: 2, belongings: 2, food: 3, expenses: 2 },
  },
  {
    name: "[Demo] Phạm Thu Trang",
    email: "demo-user-04@roommate.test",
    age: 20,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 2200,
    budget_max: 3200,
    move_days: 45,
    bio: "SV năm 3 PTIT. Thích sạch sẽ, ngăn nắp, cuối tuần hay về quê Nam Định. Cần bạn nữ ở ghép căn hộ mini quanh Mộ Lao hoặc Chiến Thắng.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 5, guests: 2, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [4, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 4, clean: 5, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Đỗ Quang Huy",
    email: "demo-user-05@roommate.test",
    age: 22,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 2500,
    budget_max: 3500,
    move_days: 30,
    bio: "Năm cuối PTIT đang làm đồ án tốt nghiệp kiêm thực tập. Thỉnh thoảng có hút thuốc ngoài ban công, tìm bạn thoải mái tính tình.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 5, clean: 3, guests: 3, pets: 2 },
    tolerances: { sleep: [3, 5], clean: [2, 4], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 4, clean: 3, guests: 2, pets: 2 },
    smoking: true,
    no_smoking: false,
    pets: false,
    no_pets: false,
  },
  {
    name: "[Demo] Vũ Phương Linh",
    email: "demo-user-06@roommate.test",
    age: 19,
    school: "PTIT",
    area: "Hà Đông",
    budget_min: 1700,
    budget_max: 2500,
    move_days: 15,
    bio: "K23 mới lên Hà Nội, tính ít nói nhưng dễ gần. Muốn tìm bạn nữ cùng trường để tiện trao đổi bài và đi học chung.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 4, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 1, expenses: 1 },
  },

  // 7-12: Nhóm Đại học Kiến trúc (Hà Đông / Thanh Xuân)
  {
    name: "[Demo] Hoàng Đức Minh",
    email: "demo-user-07@roommate.test",
    age: 21,
    school: "Đại học Kiến trúc",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 3200,
    move_days: 30,
    bio: "Sinh viên năm 3 Kiến trúc công trình. Đồ án nhiều nên hay thức đêm vẽ vời, đồ đạc có hơi bừa lúc nộp bài nhưng xong là dọn ngay.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 5, clean: 3, guests: 3, pets: 1 },
    tolerances: { sleep: [3, 5], clean: [2, 4], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 4, clean: 2, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
  },
  {
    name: "[Demo] Bùi Khánh Huyền",
    email: "demo-user-08@roommate.test",
    age: 20,
    school: "Đại học Kiến trúc",
    area: "Hà Đông",
    budget_min: 2200,
    budget_max: 3000,
    move_days: 30,
    bio: "Khoa Thiết kế nội thất ĐHKT. Thích decor phòng xinh xắn, sạch sẽ. Tìm bạn nữ cùng gu quanh Triều Khúc hoặc Văn Quán.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 3, clean: 5, guests: 2, pets: 4 },
    tolerances: { sleep: [2, 4], clean: [4, 5], guests: [1, 3], pets: [2, 5] },
    weights: { sleep: 3, clean: 5, guests: 3, pets: 4 },
    smoking: false,
    no_smoking: true,
    pets: true,
    no_pets: false,
    lifestyle: { quiet: 2, chores: 1, overnight: 2, belongings: 2, food: 2, expenses: 1 },
  },
  {
    name: "[Demo] Đặng Tiến Đạt",
    email: "demo-user-09@roommate.test",
    age: 22,
    school: "Đại học Kiến trúc",
    area: "Thanh Xuân",
    budget_min: 1800,
    budget_max: 2600,
    move_days: 15,
    bio: "Năm 4 Kiến trúc Quy hoạch. Tính tình vui vẻ, hòa đồng, hay rủ bạn bè qua làm nhóm. Cần tìm phòng quanh Nguyễn Trãi - Phùng Hưng.",
    gender: "Nam",
    preferred_gender: "Không quan trọng",
    habits: { sleep: 4, clean: 3, guests: 4, pets: 1 },
    tolerances: { sleep: [2, 5], clean: [2, 4], guests: [2, 5], pets: [1, 3] },
    weights: { sleep: 3, clean: 2, guests: 4, pets: 2 },
    smoking: false,
    no_smoking: false,
    pets: false,
    no_pets: false,
  },
  {
    name: "[Demo] Ngô Thùy Chi",
    email: "demo-user-10@roommate.test",
    age: 19,
    school: "Đại học Kiến trúc",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 2800,
    move_days: 30,
    bio: "SV năm 2 Kiến trúc. Không hút thuốc, ít khi dẫn bạn về phòng. Muốn tìm bạn nữ ngủ trước 0h để đảm bảo sức khỏe.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Dương Quốc Bảo",
    email: "demo-user-11@roommate.test",
    age: 23,
    school: "Đại học Kiến trúc",
    area: "Thanh Xuân",
    budget_min: 2500,
    budget_max: 3800,
    move_days: 45,
    bio: "Kỳ cuối Kiến trúc đang đi làm thêm tại studio thiết kế. Cần tìm bạn ở chung cư mini hoặc căn hộ 2 ngủ khu Triều Khúc - Thanh Xuân.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 4, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [2, 5], clean: [3, 5], guests: [1, 3], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
    lifestyle: { quiet: 1, chores: 2, overnight: 2, belongings: 1, food: 1, expenses: 2 },
  },
  {
    name: "[Demo] Lý Thanh Thảo",
    email: "demo-user-12@roommate.test",
    age: 20,
    school: "Đại học Kiến trúc",
    area: "Hà Đông",
    budget_min: 1600,
    budget_max: 2400,
    move_days: 15,
    bio: "Sinh viên ĐHKT khoa Đồ họa. Thích nấu ăn, sạch sẽ, không gian ngăn nắp. Có nuôi 1 bé hamster nhỏ k kêu k hôi.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 3, clean: 4, guests: 2, pets: 3 },
    tolerances: { sleep: [2, 4], clean: [3, 5], guests: [1, 3], pets: [1, 4] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 3 },
    smoking: false,
    no_smoking: true,
    pets: true,
    no_pets: false,
  },

  // 13-18: Nhóm Học viện An ninh (Hà Đông / Thanh Xuân)
  {
    name: "[Demo] Phan Việt Hoàng",
    email: "demo-user-13@roommate.test",
    age: 21,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2500,
    move_days: 30,
    bio: "Sinh viên Học viện An ninh C500. Thói quen giờ giấc nghiêm túc, dậy 5h30 tập thể dục, ngủ 22h30. Tìm bạn nam cùng nếp sống quy củ.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 1, clean: 5, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 2], clean: [4, 5], guests: [1, 2], pets: [1, 1] },
    weights: { sleep: 5, clean: 5, guests: 4, pets: 4 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 1, expenses: 1 },
  },
  {
    name: "[Demo] Trịnh Mai Phương",
    email: "demo-user-14@roommate.test",
    age: 20,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 3000,
    move_days: 30,
    bio: "SV năm 3 Học viện An ninh. Tính tự lập, gọn gàng, tôn trọng sự riêng tư của người khác. Tìm bạn nữ ở ghép khu km10 Nguyễn Trãi.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Hà Trọng Nghĩa",
    email: "demo-user-15@roommate.test",
    age: 22,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2700,
    move_days: 15,
    bio: "Học viện An ninh năm cuối. Không bia rượu thuốc lá trong phòng. Thích thể thao, cuối tuần hay chạy bộ hồ Văn Quán.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 1, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [1, 2], clean: [3, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 2, pets: 3 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 2, expenses: 1 },
  },
  {
    name: "[Demo] Đào Ngọc Ánh",
    email: "demo-user-16@roommate.test",
    age: 20,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 2200,
    budget_max: 3300,
    move_days: 30,
    bio: "Sinh viên C500, hay tự nấu ăn cơm nhà mang đi học. Cần tìm 1 bạn nữ cùng thuê phòng khép kín sạch đẹp quanh đường 19/5.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 5, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [4, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 3, clean: 5, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Lưu Văn Hùng",
    email: "demo-user-17@roommate.test",
    age: 21,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 1700,
    budget_max: 2600,
    move_days: 45,
    bio: "Sinh viên năm 3 chuyên ngành điều tra. Thẳng tính, sòng phẳng chi phí, có trách nhiệm với việc chung của phòng.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 2, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Mai Diệu Linh",
    email: "demo-user-18@roommate.test",
    age: 19,
    school: "Học viện An ninh",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 3000,
    move_days: 30,
    bio: "Năm 2 HV An ninh, thỉnh thoảng thích đọc sách và nghe nhạc thư giãn. Tìm bạn nữ cùng phòng không hút thuốc và không mang thú cưng.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 1] },
    weights: { sleep: 4, clean: 4, guests: 3, pets: 4 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 1, expenses: 1 },
  },

  // 19-24: Nhóm Đại học Đại Nam (Hà Đông)
  {
    name: "[Demo] Chu Đình Trọng",
    email: "demo-user-19@roommate.test",
    age: 20,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2300,
    move_days: 15,
    bio: "Khoa Dược ĐH Đại Nam, cơ sở Xa La / Ba La. Học hành bận rộn nên tối chỉ về ngủ. Tìm bạn nam chia tiền phòng khu Ba La hoặc Yên Nghĩa.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 3, clean: 4, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Phùng Bảo Châu",
    email: "demo-user-20@roommate.test",
    age: 19,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 1800,
    budget_max: 2600,
    move_days: 30,
    bio: "SV năm 2 khoa Quản trị kinh doanh Đại Nam. Có nuôi 1 bé mèo cưng rất quấn người, sạch sẽ đã tiêm phòng đầy đủ. Tìm bạn nữ yêu mèo.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 3, clean: 4, guests: 2, pets: 5 },
    tolerances: { sleep: [2, 4], clean: [3, 5], guests: [1, 3], pets: [3, 5] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 5 },
    smoking: false,
    no_smoking: true,
    pets: true,
    no_pets: false,
    lifestyle: { quiet: 2, chores: 2, overnight: 2, belongings: 1, food: 2, expenses: 2 },
  },
  {
    name: "[Demo] Đoàn Minh Trí",
    email: "demo-user-21@roommate.test",
    age: 21,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 1600,
    budget_max: 2400,
    move_days: 30,
    bio: "Năm 3 Đại Nam, thích chơi game ban đêm với bạn bè, hay thức muộn tới 1-2h sáng. Tìm bạn nam cùng gu cú đêm cho dễ sinh hoạt.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 5, clean: 3, guests: 3, pets: 1 },
    tolerances: { sleep: [4, 5], clean: [2, 4], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 5, clean: 2, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: false,
    pets: false,
    no_pets: false,
  },
  {
    name: "[Demo] Cao Thùy Dung",
    email: "demo-user-22@roommate.test",
    age: 20,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 2000,
    budget_max: 2900,
    move_days: 15,
    bio: "SV năm 3 Khoa Ngôn ngữ Anh ĐH Đại Nam. Thích nấu ăn, dọn dẹp nhà cửa. Tìm bạn nữ cùng trường chia phòng khu Xa La.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 5, guests: 2, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [4, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 3, clean: 5, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 2, belongings: 1, food: 3, expenses: 1 },
  },
  {
    name: "[Demo] Tạ Anh Khoa",
    email: "demo-user-23@roommate.test",
    age: 22,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 1900,
    budget_max: 2800,
    move_days: 45,
    bio: "K14 Đại Nam ngành CNTT. Có hút thuốc lá nhưng chỉ ra ban công, không hút trong phòng kín. Tìm bạn nam thoải mái dễ tính.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 4, clean: 3, guests: 3, pets: 2 },
    tolerances: { sleep: [3, 5], clean: [2, 4], guests: [1, 4], pets: [1, 3] },
    weights: { sleep: 3, clean: 2, guests: 3, pets: 2 },
    smoking: true,
    no_smoking: false,
    pets: false,
    no_pets: false,
  },
  {
    name: "[Demo] Lâm Yến Nhi",
    email: "demo-user-24@roommate.test",
    age: 18,
    school: "Đại học Đại Nam",
    area: "Hà Đông",
    budget_min: 1500,
    budget_max: 2200,
    move_days: 15,
    bio: "Tân sinh viên K18 ĐH Đại Nam. Vừa nhập học muốn tìm chị khóa trên hoặc bạn nữ cùng khóa ở chung cho đỡ bỡ ngỡ.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 3] },
    weights: { sleep: 4, clean: 4, guests: 3, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: false,
  },

  // 25-30: Nhóm Đi làm (Cầu Giấy & Hà Đông & Thanh Xuân)
  {
    name: "[Demo] Lương Thế Vinh",
    email: "demo-user-25@roommate.test",
    age: 24,
    school: "Đi làm",
    area: "Cầu Giấy",
    budget_min: 2800,
    budget_max: 4000,
    move_days: 30,
    bio: "Kỹ sư phần mềm làm việc tại Duy Tân Cầu Giấy. Giờ giấc linh hoạt, hay làm việc remote. Cần căn hộ 2 ngủ văn minh, sạch sẽ.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 4, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [2, 5], clean: [3, 5], guests: [1, 3], pets: [1, 3] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 2, overnight: 2, belongings: 1, food: 1, expenses: 2 },
  },
  {
    name: "[Demo] Quách Hải Yến",
    email: "demo-user-26@roommate.test",
    age: 23,
    school: "Đi làm",
    area: "Cầu Giấy",
    budget_min: 2500,
    budget_max: 3800,
    move_days: 15,
    bio: "Nhân viên văn phòng mảng truyền thông khu Cầu Giấy. Thích nấu ăn, nuôi 1 bé mèo Anh lông ngắn ngoan hiền. Tìm bạn nữ cùng ở ghép.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 3, clean: 5, guests: 2, pets: 5 },
    tolerances: { sleep: [2, 4], clean: [4, 5], guests: [1, 3], pets: [3, 5] },
    weights: { sleep: 3, clean: 5, guests: 2, pets: 5 },
    smoking: false,
    no_smoking: true,
    pets: true,
    no_pets: false,
    lifestyle: { quiet: 2, chores: 1, overnight: 2, belongings: 2, food: 3, expenses: 1 },
  },
  {
    name: "[Demo] Đinh Công Thành",
    email: "demo-user-27@roommate.test",
    age: 25,
    school: "Đi làm",
    area: "Cầu Giấy",
    budget_min: 2700,
    budget_max: 4000,
    move_days: 30,
    bio: "Chuyên viên tài chính ngân hàng. Đi làm cả ngày từ sáng đến tối mịt, cuối tuần thích yên tĩnh nghỉ ngơi hoặc đi cafe với bạn.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 3, clean: 4, guests: 1, pets: 1 },
    tolerances: { sleep: [2, 4], clean: [3, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 4, pets: 3 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Triệu Phương Thảo",
    email: "demo-user-28@roommate.test",
    age: 23,
    school: "Đi làm",
    area: "Cầu Giấy",
    budget_min: 2600,
    budget_max: 3700,
    move_days: 30,
    bio: "Làm marketing agency gần Trần Thái Tông. Đi làm cả ngày, tối về thích xem phim, nghe podcast. Tìm bạn nữ chia căn chung cư 2PN.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 3, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [2, 4], clean: [3, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 3, clean: 4, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 2, overnight: 2, belongings: 1, food: 1, expenses: 2 },
  },
  {
    name: "[Demo] Nguyễn Văn Kiên",
    email: "demo-user-29@roommate.test",
    age: 24,
    school: "Đi làm",
    area: "Hà Đông",
    budget_min: 2200,
    budget_max: 3500,
    move_days: 15,
    bio: "Làm việc tại khu công nghệ Tố Hữu Hà Đông. Hay thức khuya nghiên cứu tài liệu, không hút thuốc. Cần tìm bạn nam ở chung cư quanh Lê Văn Lương kéo dài.",
    gender: "Nam",
    preferred_gender: "Nam",
    habits: { sleep: 5, clean: 4, guests: 2, pets: 1 },
    tolerances: { sleep: [3, 5], clean: [3, 5], guests: [1, 3], pets: [1, 2] },
    weights: { sleep: 4, clean: 4, guests: 2, pets: 2 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
  },
  {
    name: "[Demo] Trần Bảo Ngọc",
    email: "demo-user-30@roommate.test",
    age: 23,
    school: "Đi làm",
    area: "Thanh Xuân",
    budget_min: 2400,
    budget_max: 3600,
    move_days: 30,
    bio: "Làm nhân sự tại Nguyễn Trãi. Tính cách cẩn thận, sạch sẽ, muốn tìm bạn nữ cùng chia tiền phòng chung cư mini hoặc nhà riêng.",
    gender: "Nữ",
    preferred_gender: "Nữ",
    habits: { sleep: 2, clean: 5, guests: 1, pets: 1 },
    tolerances: { sleep: [1, 3], clean: [4, 5], guests: [1, 2], pets: [1, 2] },
    weights: { sleep: 4, clean: 5, guests: 4, pets: 3 },
    smoking: false,
    no_smoking: true,
    pets: false,
    no_pets: true,
    lifestyle: { quiet: 1, chores: 1, overnight: 1, belongings: 1, food: 1, expenses: 1 },
  },
];

// Showcase accounts A & B
export const SHOWCASE_A: DemoProfileDef = {
  name: "Minh Anh (demo)",
  email: "demo-a@roommate.test",
  age: 20,
  school: "PTIT",
  area: "Hà Đông",
  budget_min: 2000,
  budget_max: 3200,
  move_days: 30,
  bio: "Sinh viên năm 3 PTIT. Thói quen sinh hoạt quy củ, ngủ trước 23h. Muốn tìm bạn nữ cùng phòng gọn gàng, ít tụ tập bạn bè về phòng để tập trung học và làm đồ án.",
  gender: "Nữ",
  preferred_gender: "Nữ",
  habits: { sleep: 2, clean: 4, guests: 1, pets: 1 },
  tolerances: { sleep: [1, 3], clean: [3, 5], guests: [1, 2], pets: [1, 3] },
  weights: { sleep: 4, clean: 4, guests: 3, pets: 2 },
  smoking: false,
  no_smoking: true,
  pets: false,
  no_pets: false,
  lifestyle: {
    quiet: 1,
    chores: 1,
    overnight: 1,
    belongings: 1,
    food: 1,
    expenses: 1,
    privacy: 1,
    feedback: 1,
    guests: 1,
    schedule: 1,
  },
};

export const SHOWCASE_B: DemoProfileDef = {
  name: "Thu Hà (demo)",
  email: "demo-b@roommate.test",
  age: 21,
  school: "Đại học Kiến trúc",
  area: "Hà Đông",
  budget_min: 2200,
  budget_max: 3500,
  move_days: 30,
  bio: "Sinh viên năm 4 ĐH Kiến trúc. Tính cách vui vẻ hòa đồng, sạch sẽ. Đợt này làm đồ án tốt nghiệp nên hay thức khuya vẽ bài và thỉnh thoảng có bạn nhóm qua thảo luận bài tập.",
  gender: "Nữ",
  preferred_gender: "Nữ",
  habits: { sleep: 4, clean: 4, guests: 3, pets: 2 },
  tolerances: { sleep: [3, 5], clean: [3, 5], guests: [2, 4], pets: [1, 3] },
  weights: { sleep: 3, clean: 4, guests: 3, pets: 2 },
  smoking: false,
  no_smoking: true,
  pets: false,
  no_pets: false,
  lifestyle: {
    quiet: 3,
    chores: 2,
    overnight: 2,
    belongings: 2,
    food: 2,
    expenses: 2,
    privacy: 2,
    feedback: 2,
    guests: 3,
    schedule: 3,
  },
};

interface DemoListingDef {
  userIndex: number;
  kind: "has-room" | "seek-together";
  title: string;
  area: string;
  price: number;
  slots: number;
  move_in: string;
  description: string;
}

const DEMO_LISTINGS: DemoListingDef[] = [
  // 1. Tin có dấu hiệu lừa đảo để demo task 2.7
  {
    userIndex: 0,
    kind: "has-room",
    title: "Phòng studio full đồ Mộ Lao, chuyển cọc giữ chỗ trước chỉ còn hôm nay",
    area: "Mộ Lao, Hà Đông",
    price: 1800000,
    slots: 1,
    move_in: "2026-11-20",
    description:
      "Phòng khép kín đầy đủ tiện nghi điều hòa nóng lạnh, giá rẻ giật mình 1tr8 bao trọn gói điện nước. Do nhiều người hỏi nên ưu tiên bạn nào chuyển cọc giữ chỗ trước qua stk để giữ phòng, chỉ còn hôm nay thôi nhé.",
  },
  // 2-6: Tin thực tế bình thường
  {
    userIndex: 1,
    kind: "has-room",
    title: "Tìm 1 bạn nữ ghép phòng chung cư mini Triều Khúc",
    area: "Triều Khúc, Thanh Xuân",
    price: 2000000,
    slots: 1,
    move_in: "2026-11-25",
    description:
      "Phòng CCMN 28m2 tầng 3 thang máy, đủ đồ giường tủ điều hòa máy giặt. Cần tìm 1 bạn nữ sạch sẽ, hòa đồng ở cùng chia đôi tiền phòng. Điện 3.5k/số, nước 100k/người.",
  },
  {
    userIndex: 2,
    kind: "seek-together",
    title: "Tìm bạn nam cùng tìm phòng khu Văn Quán - Học viện An ninh",
    area: "Văn Quán, Hà Đông",
    price: 2500000,
    slots: 1,
    move_in: "2026-12-01",
    description:
      "Mình sinh viên năm 3 Học viện An ninh, tính tình hòa đồng không hút thuốc, muốn tìm 1 bạn nam cùng tìm phòng 2 phòng ngủ hoặc 1 phòng lớn ở ghép quanh Văn Quán để tiện đi học.",
  },
  {
    userIndex: 3,
    kind: "has-room",
    title: "Nhượng 1 suất ở ghép nhà riêng ngõ 68 Triều Khúc gần Kiến trúc",
    area: "Hà Đông",
    price: 1700000,
    slots: 1,
    move_in: "2026-11-18",
    description:
      "Phòng rộng 25m2 có ban công thoáng mát, vệ sinh khép kín. Nhà có bếp riêng tầng 1, chỗ để xe rộng rãi miễn phí. Cần tìm bạn sinh viên ở ghép, giờ giấc tự do không chung chủ.",
  },
  {
    userIndex: 4,
    kind: "seek-together",
    title: "Sinh viên PTIT tìm 1-2 bạn tìm chung cư The Pride Tố Hữu",
    area: "Hà Đông",
    price: 3000000,
    slots: 2,
    move_in: "2026-11-30",
    description:
      "Mình đang học PTIT, muốn rủ 1-2 bạn cùng thuê căn hộ chung cư 2 phòng ngủ để ở cho thoải mái và an ninh. Đã nhắm vài căn khu Tố Hữu, ngân sách mỗi người khoảng 2tr5 - 3tr/tháng.",
  },
  {
    userIndex: 5,
    kind: "has-room",
    title: "Tìm bạn nữ ở ghép căn hộ 2PN Dịch Vọng Hậu gần ĐHQG",
    area: "Cầu Giấy",
    price: 2800000,
    slots: 1,
    move_in: "2026-12-05",
    description:
      "Căn hộ 65m2 2 phòng ngủ đã đủ nội thất sofa, máy giặt, tủ lạnh, bếp từ. Mình ở 1 phòng, còn 1 phòng riêng muốn tìm bạn nữ đi làm hoặc sinh viên gọn gàng ở cùng. Không tụ tập ồn ào.",
  },
  // 7-12: thêm tin cho bảng tin đỡ trống
  {
    userIndex: 6,
    kind: "has-room",
    title: "Phòng gác xép Nguyễn Trãi gần ĐH KHXH&NV, tìm 1 bạn nam",
    area: "Thanh Xuân",
    price: 1600000,
    slots: 1,
    move_in: "2026-11-28",
    description:
      "Phòng 25m2 có gác xép, cửa sổ thoáng, khóa vân tay. Mình đi làm hành chính, giờ giấc ổn định, ngủ trước 23h30. Tìm bạn nam không hút thuốc trong phòng, chia đôi tiền phòng 3tr2.",
  },
  {
    userIndex: 7,
    kind: "has-room",
    title: "Ở ghép nhà nguyên căn Văn Phú, phòng riêng có ban công",
    area: "Văn Phú, Hà Đông",
    price: 2200000,
    slots: 2,
    move_in: "2026-12-01",
    description:
      "Nhà 4 tầng, mỗi người 1 phòng riêng, bếp và phòng khách dùng chung. Hiện có 2 bạn nữ là sinh viên năm cuối. Lịch dọn dẹp chia theo tuần, khách đến chơi báo trước trong nhóm chung.",
  },
  {
    userIndex: 8,
    kind: "seek-together",
    title: "Đi làm ở Duy Tân, tìm 1 bạn cùng thuê căn 1PN khu Cầu Giấy",
    area: "Cầu Giấy",
    price: 3500000,
    slots: 1,
    move_in: "2026-12-10",
    description:
      "Mình làm IT, hay làm việc ở nhà 2 buổi/tuần. Muốn tìm bạn sạch sẽ, ít tụ tập, ngân sách mỗi người khoảng 3–3.5tr. Ưu tiên chung cư có bảo vệ.",
  },
  {
    userIndex: 9,
    kind: "has-room",
    title: "Cần 1 bạn nữ ở ghép CCMN Chiến Thắng, gần ĐH Kiến trúc",
    area: "Văn Quán, Hà Đông",
    price: 1500000,
    slots: 1,
    move_in: "2026-11-22",
    description:
      "Phòng 30m2 khép kín, có máy giặt chung tầng, để xe miễn phí. Mình học Kiến trúc nên đôi khi thức khuya làm đồ án, sẽ dùng đèn bàn để không làm phiền bạn.",
  },
  {
    userIndex: 10,
    kind: "seek-together",
    title: "2 bạn nam PTIT tìm thêm 1 bạn thuê chung nhà Mộ Lao",
    area: "Mộ Lao, Hà Đông",
    price: 1400000,
    slots: 1,
    move_in: "2026-12-15",
    description:
      "Bọn mình năm 3 PTIT, thích đá bóng cuối tuần, không hút thuốc. Đang xem nhà 3 phòng ngủ khu Mộ Lao, cần thêm 1 bạn để chia tiền nhà khoảng 1.4tr/người.",
  },
  {
    userIndex: 11,
    kind: "has-room",
    title: "Phòng rộng 35m2 Hoàng Đạo Thúy, có bếp riêng, tìm bạn nữ",
    area: "Thanh Xuân",
    price: 2600000,
    slots: 1,
    move_in: "2026-11-30",
    description:
      "Tòa nhà mới, thang máy, điều hòa 2 chiều. Mình làm ngân hàng, đi sớm về muộn, cuối tuần hay về quê. Tìm bạn nữ gọn gàng, chia đôi tiền phòng và điện nước theo công tơ.",
  },
];

export async function clearDemoInternal(tx: Queries) {
  await tx.run(
    "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);",
  );
  // Các bảng tham chiếu users KHÔNG có ON DELETE CASCADE: phải xóa tay trước,
  // giống eraseAccount() trong server.ts, nếu không lệnh xóa user sẽ lỗi khóa ngoại.
  const demo = "(SELECT user_id FROM demo_users)";
  await tx.run(
    `DELETE FROM risk_flags WHERE (kind='message' AND ref_id IN (SELECT id FROM messages WHERE sender_id IN ${demo}))
       OR (kind='listing' AND ref_id IN (SELECT id FROM room_listings WHERE user_id IN ${demo}))
       OR (kind='profile' AND ref_id IN ${demo})`,
  );
  await tx.run(`DELETE FROM events WHERE user_id IN ${demo}`);
  await tx.run(`DELETE FROM support_replies WHERE sender_id IN ${demo}`);
  await tx.run(`DELETE FROM reports WHERE reporter_id IN ${demo} OR reported_id IN ${demo}`);
  await tx.run(`DELETE FROM expenses WHERE author_id IN ${demo} OR payer_id IN ${demo}`);
  await tx.run(`DELETE FROM agreements WHERE author_id IN ${demo}`);
  await tx.run(`DELETE FROM rewards WHERE referrer_id IN ${demo} OR referred_id IN ${demo}`);
  await tx.run(`UPDATE users SET referrer_id=NULL WHERE referrer_id IN ${demo}`);
  // Xóa tin pass đồ & chi tiết phòng của user demo
  await tx.run(
    `DELETE FROM pass_inquiries WHERE sender_id IN ${demo} OR item_id IN (SELECT id FROM pass_items WHERE user_id IN ${demo})`,
  );
  await tx.run(`DELETE FROM pass_items WHERE user_id IN ${demo}`);
  await tx.run(
    `DELETE FROM room_listing_specs WHERE listing_id IN (SELECT id FROM room_listings WHERE user_id IN ${demo})`,
  );
  // Xóa tin đăng của user demo
  await tx.run(
    "DELETE FROM room_listings WHERE user_id IN (SELECT user_id FROM demo_users);",
  );
  // Xóa câu trả lời tình huống của user demo
  await tx.run(
    "DELETE FROM lifestyle_answers WHERE user_id IN (SELECT user_id FROM demo_users);",
  );
  // Xóa hồ sơ của user demo
  await tx.run(
    "DELETE FROM profiles WHERE user_id IN (SELECT user_id FROM demo_users);",
  );
  // Xóa user trong demo_users (cascade sang sessions, invites, etc.)
  await tx.run("DELETE FROM users WHERE id IN (SELECT user_id FROM demo_users);");
  // Dọn triệt để các email demo còn sót lại nếu có
  await tx.run("DELETE FROM users WHERE email LIKE 'demo-%@roommate.test';");
  // Xóa toàn bộ demo_users
  await tx.run("DELETE FROM demo_users;");
}

export type SeedDemoResult =
  | {
      ok: true;
      seededCount: number;
      listingCount: number;
      demoA: { id: string; email: string; password: string };
      demoB: { id: string; email: string; password: string };
    }
  | {
      ok: false;
      reason: string;
      nonDemoCount?: number;
    };

export type ClearDemoResult =
  | {
      ok: true;
      deleted: number;
    }
  | {
      ok: false;
      reason: string;
    };

export type ClearAllDataResult =
  | {
      ok: true;
      deletedUsers: number;
      deletedListings: number;
      deletedPassItems: number;
      preservedAdmins: number;
    }
  | {
      ok: false;
      reason: string;
    };

export async function clearAllNonAdminData(
  c: Connection | Database,
  options: { force?: boolean } = {},
): Promise<ClearAllDataResult> {
  if (!options.force) {
    const msg =
      "Từ chối: Lệnh clear-all-data xóa toàn bộ tài khoản không phải quản trị, tin tìm trọ và tin pass đồ. Hãy thêm cờ --force để xác nhận.";
    console.log(msg);
    return { ok: false, reason: "force_required" };
  }

  const db = "db" in c ? localQueries(c as Connection) : (c as Database);
  await db.run(
    "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);",
  );
  return db.write(async (tx) => {
    const deletedUsers = await tx.count("SELECT count(*) FROM users WHERE is_admin=0");
    const deletedListings = await tx.count("SELECT count(*) FROM room_listings");
    const deletedPassItems = await tx.count("SELECT count(*) FROM pass_items");
    const preservedAdmins = await tx.count("SELECT count(*) FROM users WHERE is_admin=1");

    const wipeAllTables = [
      "risk_flags",
      "ai_events",
      "ai_usage",
      "google_auth_requests",
      "events",
      "assistant_searches",
      "assistant_actions",
      "email_tokens",
      "pass_inquiries",
      "pass_items",
      "room_listing_specs",
      "room_listing_invites",
      "room_listings",
      "media_photos",
      "household_checkin_answers",
      "household_checkins",
      "household_join_codes",
      "move_ins",
      "expenses",
      "agreements",
      "households",
      "agreement_signatures",
      "agreement_docs",
      "simulation_answers",
      "simulations",
      "invite_feedback",
      "meetings",
      "message_reads",
      "messages",
      "invites",
      "support_replies",
      "support_tickets",
      "reports",
      "blocks",
      "saved_profiles",
      "student_verifications",
      "plan_requests",
      "rewards",
      "credit_ledger",
      "demo_users",
    ];
    for (const table of wipeAllTables) {
      await tx.run(`DELETE FROM ${table}`);
    }

    const adminSubquery = "(SELECT id FROM users WHERE is_admin=1)";
    await tx.run(`DELETE FROM lifestyle_answers WHERE user_id NOT IN ${adminSubquery}`);
    await tx.run(`DELETE FROM profile_hometowns WHERE user_id NOT IN ${adminSubquery}`);
    await tx.run(`DELETE FROM google_accounts WHERE user_id NOT IN ${adminSubquery}`);
    await tx.run(`DELETE FROM sessions WHERE user_id NOT IN ${adminSubquery}`);
    await tx.run(`DELETE FROM profiles WHERE user_id NOT IN ${adminSubquery}`);
    await tx.run("UPDATE users SET referrer_id=NULL WHERE referrer_id IS NOT NULL");
    await tx.run("DELETE FROM users WHERE is_admin=0");

    console.log(
      `Đã xóa sạch dữ liệu rác: ${deletedUsers} tài khoản thường, ${deletedListings} tin phòng, ${deletedPassItems} tin pass đồ. Giữ nguyên ${preservedAdmins} tài khoản quản trị.`,
    );
    return {
      ok: true,
      deletedUsers,
      deletedListings,
      deletedPassItems,
      preservedAdmins,
    };
  });
}

export async function clearDemo(
  c: Connection | Database,
  options: { force?: boolean } = {},
): Promise<ClearDemoResult> {
  if (!isDemoAllowed() && !options.force) {
    const msg =
      "Từ chối: Lệnh clear-demo chỉ chạy khi DEMO_MODE=1 hoặc ROOMMATE_ENV=development. Dùng cờ --force nếu muốn bỏ qua.";
    console.log(msg);
    return { ok: false, reason: "env_not_allowed" };
  }

  const db = "db" in c ? localQueries(c as Connection) : (c as Database);
  return db.write(async (tx) => {
    await tx.run(
      "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);",
    );
    const count = await tx.count("SELECT count(*) FROM demo_users");
    await clearDemoInternal(tx);
    console.log(`Đã xóa sạch ${count} tài khoản demo cùng dữ liệu liên quan.`);
    return { ok: true, deleted: count };
  });
}

export async function seedDemo(
  c: Connection | Database,
  options: { force?: boolean } = {},
): Promise<SeedDemoResult> {
  if (!isDemoAllowed() && !options.force) {
    const msg =
      "Từ chối: Lệnh seed-demo chỉ chạy khi DEMO_MODE=1 hoặc ROOMMATE_ENV=development. Dùng cờ --force nếu muốn bỏ qua.";
    console.log(msg);
    return { ok: false, reason: "env_not_allowed" };
  }

  const db = "db" in c ? localQueries(c as Connection) : (c as Database);
  return db.write(async (tx) => {
    // 1. Tạo bảng demo_users
    await tx.run(
      "CREATE TABLE IF NOT EXISTS demo_users(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);",
    );

    // 2. Kiểm tra số tài khoản không phải demo
    const nonDemoCount = await tx.count(
      "SELECT count(*) FROM users WHERE id NOT IN (SELECT user_id FROM demo_users)",
    );
    if (!options.force && nonDemoCount > 5) {
      const msg = `Từ chối: CSDL đã có hơn 5 tài khoản không phải demo (${nonDemoCount} tài khoản). Thao tác bị từ chối để bảo vệ dữ liệu thật. Dùng cờ --force nếu vẫn muốn tiếp tục.`;
      console.log(msg);
      return { ok: false, reason: "too_many_real_users", nonDemoCount };
    }

    // 3. Chạy lần 2 không nhân đôi dữ liệu: dọn dẹp demo cũ trước khi tạo lại
    const existingDemoCount = await tx.count("SELECT count(*) FROM demo_users");
    if (existingDemoCount > 0) {
      console.log(
        `Đã phát hiện ${existingDemoCount} tài khoản demo cũ. Đang dọn dẹp để làm mới...`,
      );
      await clearDemoInternal(tx);
    }

    const timestamp = now();
    const createdUserIds: string[] = [];

    const demoHometowns = ["Nghệ An", "Thanh Hóa", "Hà Nội", "Nam Định", "Hải Phòng", ""];
    let demoHometownIndex = 0;

    // Helper tạo một user demo
    async function insertDemoUser(
      def: DemoProfileDef,
      passwordOverride?: string,
    ): Promise<{ id: string; password: string }> {
      const password = passwordOverride ?? generateRandomPassword(12);
      const passwordHash = await hash(password, PASSWORD_OPTIONS);
      const id = uid();
      const code = await makeCode(tx);

      await tx.run(
        `INSERT INTO users(id,email,pw_hash,name,is_admin,created,referral_code,plan_start,plan_end)
         VALUES(?,?,?,?,?,?,?,?,?)`,
        id,
        def.email,
        passwordHash,
        def.name,
        0,
        timestamp,
        code,
        timestamp,
        timestamp + 30 * 86400,
      );

      await tx.run("INSERT INTO demo_users(user_id) VALUES(?)", id);

      await tx.run(
        `INSERT INTO profiles(
           user_id, age, school, area, budget_min, budget_max, move_days, bio,
           gender, preferred_gender, habits, tolerances, weights,
           smoking, no_smoking, pets, no_pets,
           active, profile_complete, confirmed, updated
         ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        def.age,
        def.school,
        def.area,
        def.budget_min,
        def.budget_max,
        def.move_days,
        def.bio,
        def.gender,
        def.preferred_gender,
        JSON.stringify(def.habits),
        JSON.stringify(def.tolerances),
        JSON.stringify(def.weights),
        def.smoking ? 1 : 0,
        def.no_smoking ? 1 : 0,
        def.pets ? 1 : 0,
        def.no_pets ? 1 : 0,
        1,
        1,
        timestamp,
        timestamp,
      );

      const hometown = demoHometowns[demoHometownIndex++ % demoHometowns.length];
      if (hometown) {
        await tx.run(
          "INSERT INTO profile_hometowns(user_id,hometown,search_text) VALUES(?,?,?)",
          id, hometown, catalogKey(hometown),
        );
      }

      if (def.lifestyle) {
        await tx.run(
          "INSERT INTO lifestyle_answers(user_id, answers) VALUES(?, ?)",
          id,
          JSON.stringify(def.lifestyle),
        );
      }

      return { id, password };
    }

    // 4. Tạo 30 hồ sơ [Demo] <tên Việt Nam>
    for (const def of DEMO_USERS_30) {
      const { id } = await insertDemoUser(def);
      createdUserIds.push(id);
    }

    const listingIds: string[] = [];
    const DEMO_SPECS: Array<{
      listing_type: "roommate" | "full-room" | "sublease";
      deposit: number | null;
      electric_price: string;
      water_price: string;
      service_fee: number | null;
      area_m2: number | null;
      room_style: string;
      private_bathroom: number | null;
      amenities: string[];
      house_rules: string[];
    } | null> = [
      null, // index 0: scam listing cố tình để thiếu thông tin cho banner + chip Cần hỏi
      {
        listing_type: "roommate",
        deposit: 2000000,
        electric_price: "3.500đ/kWh",
        water_price: "100.000đ/người",
        service_fee: 150000,
        area_m2: 28,
        room_style: "Chung cư mini",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Máy giặt", "Thang máy", "Chỗ để xe"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ", "Nấu ăn tự do"],
      },
      {
        listing_type: "roommate",
        deposit: null,
        electric_price: "",
        water_price: "",
        service_fee: null,
        area_m2: null,
        room_style: "Phòng trọ khép kín",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Chỗ để xe"],
        house_rules: ["Giờ giấc tự do"],
      },
      {
        listing_type: "sublease",
        deposit: 1700000,
        electric_price: "3.800đ/kWh",
        water_price: "90.000đ/người",
        service_fee: 120000,
        area_m2: 25,
        room_style: "Nhà nguyên căn",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Bếp nấu ăn", "Ban công / Cửa sổ", "Chỗ để xe"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ", "Nấu ăn tự do"],
      },
      null,
      {
        listing_type: "roommate",
        deposit: 2800000,
        electric_price: "Giá dân",
        water_price: "Giá dân",
        service_fee: 220000,
        area_m2: 65,
        room_style: "Căn hộ chung cư",
        private_bathroom: 0,
        amenities: ["Điều hòa", "Nóng lạnh", "Máy giặt", "Tủ lạnh", "Bếp nấu ăn", "Thang máy", "Ban công / Cửa sổ"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ", "Hạn chế khách qua đêm"],
      },
      {
        listing_type: "full-room",
        deposit: 3200000,
        electric_price: "3.800đ/kWh",
        water_price: "28.000đ/m³",
        service_fee: 180000,
        area_m2: 25,
        room_style: "Phòng trọ khép kín",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Khóa vân tay", "Ban công / Cửa sổ"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ"],
      },
      {
        listing_type: "roommate",
        deposit: 2200000,
        electric_price: "Giá dân",
        water_price: "Giá dân",
        service_fee: 150000,
        area_m2: 18,
        room_style: "Nhà nguyên căn",
        private_bathroom: 0,
        amenities: ["Điều hòa", "Nóng lạnh", "Máy giặt", "Bếp nấu ăn", "Ban công / Cửa sổ", "Chỗ để xe"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ", "Nấu ăn tự do"],
      },
      null,
      {
        listing_type: "sublease",
        deposit: 1500000,
        electric_price: "3.700đ/kWh",
        water_price: "100.000đ/người",
        service_fee: 130000,
        area_m2: 30,
        room_style: "Chung cư mini",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Máy giặt", "Chỗ để xe"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ"],
      },
      null,
      {
        listing_type: "full-room",
        deposit: 5200000,
        electric_price: "3.800đ/kWh",
        water_price: "100.000đ/người",
        service_fee: 200000,
        area_m2: 35,
        room_style: "Chung cư mini",
        private_bathroom: 1,
        amenities: ["Điều hòa", "Nóng lạnh", "Bếp nấu ăn", "Thang máy", "Khóa vân tay"],
        house_rules: ["Giờ giấc tự do", "Không chung chủ", "Nấu ăn tự do"],
      },
    ];

    // 5. Tạo các tin ở ghép / tìm trọ thực tế (trong đó có 1 tin dấu hiệu lừa đảo)
    for (const [idx, l] of DEMO_LISTINGS.entries()) {
      const ownerId = createdUserIds[l.userIndex];
      const listingId = uid();
      listingIds.push(listingId);
      const searchText = caseFold(`${l.title} ${l.area}`);
      await tx.run(
        `INSERT INTO room_listings(id,user_id,kind,title,area,price,slots,move_in,description,search_text,open,updated)
         VALUES(?,?,?,?,?,?,?,?,?,?,1,?)`,
        listingId,
        ownerId,
        l.kind,
        l.title,
        l.area,
        l.price,
        l.slots,
        l.move_in,
        l.description,
        searchText,
        timestamp,
      );
      const spec = DEMO_SPECS[idx];
      if (spec) {
        await tx.run(
          `INSERT INTO room_listing_specs(
             listing_id,listing_type,deposit,electric_price,water_price,service_fee,
             area_m2,room_style,private_bathroom,amenities,house_rules,updated
           ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
          listingId,
          spec.listing_type,
          spec.deposit,
          spec.electric_price,
          spec.water_price,
          spec.service_fee,
          spec.area_m2,
          spec.room_style,
          spec.private_bathroom,
          JSON.stringify(spec.amenities),
          JSON.stringify(spec.house_rules),
          timestamp,
        );
      }
    }

    // 5b. Tạo 8 món đồ pass thực tế của sinh viên quanh Hà Đông, Thanh Xuân, Cầu Giấy
    const DEMO_PASS_ITEMS: Array<{
      userIndex: number;
      title: string;
      category: "furniture" | "appliance" | "kitchen" | "study" | "decor" | "other";
      condition: "like-new" | "good" | "used" | "free";
      price: number;
      original_price: number | null;
      area: string;
      pickup_note: string;
      description: string;
    }> = [
      {
        userIndex: 1,
        title: "Tủ lạnh mini Aqua 90L còn bảo hành",
        category: "appliance",
        condition: "like-new",
        price: 1650000,
        original_price: 2950000,
        area: "Mộ Lao, Hà Đông",
        pickup_note: "Tầng 3 có thang máy, hỗ trợ bê xuống sân buổi tối sau 18h.",
        description: "Mình tốt nghiệp về quê nên pass lại tủ lạnh mini Aqua 90L mua mới 10 tháng, chạy êm, làm đá nhanh, khay kính nguyên vẹn. Qua xem và test điện thoải mái tại phòng rồi mới lấy.",
      },
      {
        userIndex: 3,
        title: "Bàn học gỗ thông chân sắt 1m2 x 60cm",
        category: "study",
        condition: "good",
        price: 380000,
        original_price: 790000,
        area: "Văn Quán, Hà Đông",
        pickup_note: "Có thể tháo gọn chân sắt chở bằng xe máy, lấy sau 17h30.",
        description: "Bàn chắc chắn không rung lắc, mặt gỗ không bong tróc, để vừa 1 màn hình 27 inch và laptop. Tặng kèm miếng lót chuột cỡ lớn cho bạn sinh viên nào qua lấy sớm.",
      },
      {
        userIndex: 5,
        title: "Ghế xoay lưới công thái học có tựa đầu",
        category: "furniture",
        condition: "like-new",
        price: 690000,
        original_price: 1350000,
        area: "Dịch Vọng, Cầu Giấy",
        pickup_note: "Xem trực tiếp gần công viên Cầu Giấy, có sẵn chỗ gửi xe.",
        description: "Ghế ngả lưng êm, piston nâng hạ mượt, lưới không võng. Mình đổi sang phòng full đồ có sẵn ghế nên pass lại cho gọn, ưu tiên bạn qua xem trực tiếp.",
      },
      {
        userIndex: 6,
        title: "Bếp từ đơn Sunhouse kèm nồi lẩu inox",
        category: "kitchen",
        condition: "good",
        price: 320000,
        original_price: 680000,
        area: "Nguyễn Trãi, Thanh Xuân",
        pickup_note: "Qua thử đun nước trực tiếp gần ĐH KHXH&NV.",
        description: "Bếp dùng kỹ nên mặt kính sạch, phím bấm nhạy, nấu mì và kho thịt rất nhanh. Pass luôn cả bộ bếp kèm nồi inox 24cm cho bạn nào mới dọn phòng.",
      },
      {
        userIndex: 7,
        title: "Đệm bông ép 1m6 x 2m dày 9cm gập 3",
        category: "decor",
        condition: "good",
        price: 450000,
        original_price: 1100000,
        area: "Văn Phú, Hà Đông",
        pickup_note: "Gập 3 buộc sau xe máy chở được, đã giặt sạch vỏ bọc.",
        description: "Đệm phẳng không xẹp lún, mình luôn trải ga bọc nên ruột đệm còn trắng sạch. Chuyển sang phòng giường 1m2 nên nhượng lại giá sinh viên.",
      },
      {
        userIndex: 8,
        title: "Quạt đứng Senko 5 cánh chạy êm",
        category: "appliance",
        condition: "used",
        price: 180000,
        original_price: 450000,
        area: "Xuân Thủy, Cầu Giấy",
        pickup_note: "Lấy buổi trưa hoặc cuối tuần quanh ngõ 165 Xuân Thủy.",
        description: "Quạt gió khỏe, 3 tốc độ ổn định, cánh và lồng mình vừa tháo rửa sạch sẽ. Phù hợp bạn nào cần thêm quạt tiết kiệm điện điều hòa mùa hè.",
      },
      {
        userIndex: 9,
        title: "Giá sách gỗ 4 tầng + đèn bàn học chống cận",
        category: "study",
        condition: "like-new",
        price: 260000,
        original_price: 540000,
        area: "Chiến Thắng, Hà Đông",
        pickup_note: "Gần ĐH Kiến trúc, lấy combo fix nhẹ xăng xe.",
        description: "Kệ gỗ 4 tầng đựng được nhiều giáo trình dày, đèn bàn 3 chế độ ánh sáng ấm/trắng tiện học đêm không chói bạn cùng phòng.",
      },
      {
        userIndex: 10,
        title: "Tặng giá phơi inox chữ A và 15 móc áo",
        category: "decor",
        condition: "free",
        price: 0,
        original_price: null,
        area: "Mộ Lao, Hà Đông",
        pickup_note: "Qua lấy trước Chủ nhật ở ngõ 3 Mộ Lao, nhắn mình hẹn giờ nhé.",
        description: "Nhóm mình sắp chuyển sang căn hộ có giàn phơi sẵn nên tặng lại giá phơi inox còn chắc chắn kèm một bó móc nhựa cho bạn sinh viên mới lên nhập học.",
      },
    ];

    for (const [i, item] of DEMO_PASS_ITEMS.entries()) {
      const ownerId = createdUserIds[item.userIndex];
      const itemId = uid();
      const itemTs = timestamp - i * 3600;
      await tx.run(
        `INSERT INTO pass_items(id,user_id,title,category,condition,price,original_price,area,pickup_note,description,search_text,status,created,updated)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,'available',?,?)`,
        itemId,
        ownerId,
        item.title,
        item.category,
        item.condition,
        item.price,
        item.original_price,
        item.area,
        item.pickup_note,
        item.description,
        caseFold(`${item.title} ${item.area} ${item.description}`),
        itemTs,
        itemTs,
      );
    }

    // 6. Tạo 2 tài khoản trình diễn A (Minh Anh) và B (Thu Hà)
    const passA = generateRandomPassword(14);
    const passB = generateRandomPassword(14);
    const userA = await insertDemoUser(SHOWCASE_A, passA);
    const userB = await insertDemoUser(SHOWCASE_B, passB);

    // 7. Hoạt động mẫu (lời mời, chat, lịch hẹn, nhà chung, hóa đơn...) để web không trống.
    // Không tạo kết nối giữa Minh Anh và Thu Hà: kịch bản demo tự làm bước đó.
    const activity = await seedActivity(tx, {
      a: userA.id,
      b: userB.id,
      others: createdUserIds,
      scamListingId: listingIds[0],
      timestamp,
    });

    // Mật khẩu sinh ngẫu nhiên, in ra console MỘT lần, không ghi vào file.
    console.log("\n==================================================");
    console.log("          TÀI KHOẢN TRÌNH DIỄN (DEMO)");
    console.log("==================================================");
    console.log("1. Minh Anh (demo)");
    console.log(`   - Email:    ${SHOWCASE_A.email}`);
    console.log(`   - Mật khẩu: ${passA}`);
    console.log("2. Thu Hà (demo)");
    console.log(`   - Email:    ${SHOWCASE_B.email}`);
    console.log(`   - Mật khẩu: ${passB}`);
    console.log("--------------------------------------------------");
    console.log(`Đã tạo thành công:`);
    console.log(`- 30 hồ sơ sinh viên/người đi làm mẫu (Hà Đông, Thanh Xuân, Cầu Giấy)`);
    console.log("- 2 tài khoản trình diễn đủ điều kiện ghép đôi, có điểm chi tiết theo thói quen, trường và quê quán");
    console.log(`- ${DEMO_LISTINGS.length} tin ở ghép (bao gồm 1 tin có dấu hiệu lừa đảo để demo cảnh báo)`);
    console.log(`- ${activity.invites} lời mời, ${activity.messages} tin nhắn, ${activity.households} nhà chung, ${activity.expenses} khoản chi`);
    console.log("==================================================\n");

    return {
      ok: true,
      seededCount: DEMO_USERS_30.length + 2,
      listingCount: DEMO_LISTINGS.length,
      demoA: { id: userA.id, email: SHOWCASE_A.email, password: passA },
      demoB: { id: userB.id, email: SHOWCASE_B.email, password: passB },
    };
  });
}

const DAY_SECONDS = 86400;

function isoDay(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/**
 * Tạo hoạt động mẫu cho các tài khoản demo. Chỉ dùng tx.run (không đọc lại dữ liệu vừa ghi)
 * để chạy được cả với batch trên Turso.
 */
async function seedActivity(
  tx: Queries,
  o: { a: string; b: string; others: string[]; scamListingId?: string; timestamp: number },
) {
  const { a, b, others: x, timestamp: t } = o;
  const counts = { invites: 0, messages: 0, households: 0, expenses: 0 };
  const ago = (days: number, hours = 0) =>
    t - Math.round(days * DAY_SECONDS + hours * 3600);

  async function event(name: string, userId: string, refId: string | null, at: number) {
    await tx.run(
      "INSERT INTO events(id,user_id,name,ref_id,area,created) VALUES(?,?,?,?,?,?)",
      uid(), userId, name, refId, null, at,
    );
  }

  async function invite(from: string, to: string, status: string, created: number, updated = created) {
    const id = uid();
    await tx.run(
      "INSERT INTO invites(id,from_id,to_id,status,created,updated) VALUES(?,?,?,?,?,?)",
      id, from, to, status, created, updated,
    );
    counts.invites++;
    await event("invite_sent", from, id, created);
    if (status === "accepted") await event("invite_accepted", to, id, updated);
    if (status === "declined") await event("invite_declined", to, id, updated);
    return id;
  }

  /** lines: [người gửi, nội dung]; readBy: những người đã đọc tới tin cuối cùng. */
  async function chat(
    inviteId: string,
    start: number,
    lines: [string, string][],
    readBy: string[] = [],
    gapMinutes = 9,
  ) {
    let last = "";
    for (const [i, [sender, body]] of lines.entries()) {
      last = uid();
      await tx.run(
        "INSERT INTO messages(id,invite_id,sender_id,body,created) VALUES(?,?,?,?,?)",
        last, inviteId, sender, body, start + i * gapMinutes * 60,
      );
      counts.messages++;
      if (i === 0) await event("chat_first_message", sender, inviteId, start);
    }
    for (const user of readBy) {
      await tx.run(
        `INSERT INTO message_reads(invite_id,user_id,message_id) VALUES(?,?,?)
         ON CONFLICT(invite_id,user_id) DO UPDATE SET message_id=excluded.message_id`,
        inviteId, user, last,
      );
    }
    return last;
  }

  async function meeting(
    inviteId: string, proposer: string, startsAt: number,
    location: string, note: string, status: string, created: number,
  ) {
    await tx.run(
      "INSERT INTO meetings(id,invite_id,proposer_id,starts_at,location,note,status,created) VALUES(?,?,?,?,?,?,?,?)",
      uid(), inviteId, proposer, startsAt, location, note, status, created,
    );
  }

  async function decline(from: string, to: string, days: number, reasons: string[]) {
    const id = await invite(from, to, "declined", ago(days + 1), ago(days));
    await tx.run(
      "INSERT INTO invite_feedback(invite_id,user_id,reasons,created) VALUES(?,?,?,?)",
      id, to, JSON.stringify(reasons), ago(days),
    );
  }

  // ---------- Minh Anh ----------
  // Đã ở chung với Trần Thị Mai: chat, lịch hẹn đã xác nhận, nhà chung, hóa đơn, chuyển vào 12 ngày trước.
  const mai = await invite(x[1], a, "accepted", ago(20), ago(19, 20));
  await chat(mai, ago(19, 19), [
    [x[1], "Chào Minh Anh, mình thấy hồ sơ bạn ghi ngủ trước 23h giống mình nên mạnh dạn mời nè 😊"],
    [a, "Chào Mai! Mình cũng đang tìm người ở lâu dài khu Mỗ Lao. Phòng bên bạn giá bao nhiêu vậy?"],
    [x[1], "Phòng 502 chung cư mini, 4tr8 chia đôi là 2tr4/người, điện nước tính riêng theo số."],
    [a, "Ok hợp ngân sách của mình. Bạn có hay dẫn bạn bè về chơi không?"],
    [x[1], "Thỉnh thoảng cuối tuần thôi, mình sẽ báo trước trong nhóm. Còn bạn thì sao?"],
    [a, "Mình ít lắm. Hay mình hẹn xem phòng thứ 7 này nhé?"],
    [x[1], "Được nè, 9h sáng thứ 7 nhé. Mình gửi lịch hẹn trên app luôn."],
    [a, "Tuyệt, hẹn gặp bạn!"],
  ], [a, x[1]], 14);
  await meeting(mai, x[1], ago(17, -9), "Sảnh tòa nhà 502, ngõ 3 Mỗ Lao",
    "Xem phòng và nói chuyện về lịch dọn dẹp", "confirmed", ago(19, 17));
  await event("meeting_confirmed", a, mai, ago(19, 16));
  await chat(mai, ago(1, 3), [
    [x[1], "Tháng này mình đóng tiền phòng rồi nha, bạn chuyển lại mình 2tr4 khi tiện nhé"],
    [a, "Ok Mai, tối nay mình chuyển. Cuối tuần này đến lượt mình dọn nhà tắm nhé"],
    [x[1], "Thank you 🙌 Nhớ mua thêm nước rửa bát giúp mình với"],
  ], [x[1]], 25);
  const house = uid();
  await tx.run(
    "INSERT INTO households(id,invite_id,name,created) VALUES(?,?,?,?)",
    house, mai, "Phòng 502 – Mỗ Lao", ago(15),
  );
  counts.households++;
  await event("household_created", a, house, ago(15));
  for (const user of [a, x[1]]) {
    await tx.run(
      "INSERT INTO move_ins(household_id,user_id,move_in_date,created) VALUES(?,?,?,?)",
      house, user, isoDay(ago(12)), ago(12),
    );
  }
  await event("move_in_confirmed", a, house, ago(12));
  await event("checkin_d7", a, house, ago(5));
  const expenses: [string, string, number, number][] = [
    [x[1], "Tiền phòng tháng 11", 4800000, 11],
    [a, "Tiền điện tháng 10", 412000, 9],
    [a, "Nước rửa bát, giấy vệ sinh, túi rác", 186000, 7],
    [x[1], "Tiền mạng Viettel 3 tháng", 540000, 6],
    [a, "Gas nấu ăn", 390000, 3],
    [x[1], "Sửa vòi nước nhà tắm", 150000, 1],
  ];
  for (const [payer, title, amount, days] of expenses) {
    await tx.run(
      "INSERT INTO expenses(id,household_id,author_id,payer_id,title,amount,created) VALUES(?,?,?,?,?,?,?)",
      uid(), house, payer, payer, title, amount, ago(days),
    );
    counts.expenses++;
  }

  // Đang nói chuyện với Phạm Thu Trang: có tin chưa đọc + lịch hẹn chờ phản hồi.
  const trang = await invite(a, x[3], "accepted", ago(4), ago(3, 20));
  await chat(trang, ago(3, 18), [
    [a, "Chào Trang, mình thấy bạn cũng học PTIT và tìm phòng khu Hà Đông nè"],
    [x[3], "Hi Minh Anh! Đúng rồi, mình muốn chuyển trước 1/12. Bạn đang ở đâu?"],
    [a, "Mình đang ở Mỗ Lao nhưng tháng sau bạn cùng phòng về quê, nên tìm thêm người"],
    [x[3], "Mình hơi thức khuya vì làm đồ án, có sao không bạn?"],
    [a, "Không sao, mình có thể bàn giờ yên tĩnh. Thử tính năng 'Thử sống chung trước' không?"],
    [x[3], "Được đó! Mình gửi lịch hẹn gặp luôn nha"],
  ], [x[3]], 11); // Minh Anh chưa đọc → hiện "tin mới".
  await meeting(trang, x[3], t + 2 * DAY_SECONDS + 10 * 3600, "Highlands Coffee Mỗ Lao",
    "Gặp nói chuyện trước khi xem phòng", "pending", ago(0, 5));

  // Lời mời đến (chờ Minh Anh trả lời), lời mời đi, và một lời mời Minh Anh đã từ chối.
  // Lời mời chờ tự hết hạn sau INVITE_AGE (server.ts) tính từ lúc seed, nên hãy seed sát giờ dùng.
  await invite(x[5], a, "pending", ago(0, 7));
  await invite(x[7], a, "pending", ago(0, 3));
  await invite(a, x[9], "pending", ago(0, 20));
  await decline(x[11], a, 6, ["sleep", "guests"]);

  // Hồ sơ đã lưu + phiếu hỗ trợ.
  const savedA: [number, number][] = [[13, 5], [15, 3], [17, 1]];
  for (const [i, days] of savedA) {
    await tx.run("INSERT INTO saved_profiles(user_id,profile_id,created) VALUES(?,?,?)", a, x[i], ago(days));
  }
  await tx.run(
    "INSERT INTO support_tickets(id,user_id,category,title,body,status,created,updated) VALUES(?,?,?,?,?,?,?,?)",
    uid(), a, "account", "Bao lâu thì thẻ sinh viên được duyệt?",
    "Mình đã gửi ảnh thẻ sinh viên hôm qua nhưng chưa thấy cập nhật trạng thái. Nhờ admin kiểm tra giúp mình nhé.",
    "open", ago(1), ago(1),
  );

  // ---------- Thu Hà ----------
  const phuong = await invite(b, x[13], "accepted", ago(5), ago(4, 22));
  await chat(phuong, ago(4, 20), [
    [b, "Chào Phương, mình thấy bạn tìm phòng gần Học viện Bưu chính, mình cũng vậy"],
    [x[13], "Chào Thu Hà! Bạn dự định ở bao lâu?"],
    [b, "Ít nhất 1 năm. Mình làm ca sáng nên ngủ sớm, bạn thấy ổn không?"],
    [x[13], "Ổn nha, mình cũng không thích ồn. Cuối tuần đi xem phòng cùng nhé"],
  ], [b], 16);
  await invite(x[15], b, "pending", ago(0, 10));
  await invite(x[17], b, "pending", ago(0, 16));
  const savedB: [number, number][] = [[19, 4], [21, 2]];
  for (const [i, days] of savedB) {
    await tx.run("INSERT INTO saved_profiles(user_id,profile_id,created) VALUES(?,?,?)", b, x[i], ago(days));
  }

  // ---------- Giữa các hồ sơ demo khác (cho trang Quản trị) ----------
  // Đủ ≥ 5 phản hồi từ chối để trang "Kết quả" hiện thống kê.
  await decline(x[0], x[2], 9, ["budget"]);
  await decline(x[4], x[6], 8, ["sleep", "noise"]);
  await decline(x[8], x[10], 7, ["area"]);
  await decline(x[12], x[14], 5, ["guests", "clean"]);
  await decline(x[16], x[18], 4, ["move_time"]);
  await decline(x[20], x[22], 2, ["found_someone"]);
  const pairs: [number, number, number][] = [[24, 26, 6], [25, 27, 3], [28, 0, 2]];
  for (const [from, to, days] of pairs) {
    const id = await invite(x[from], x[to], "accepted", ago(days + 1), ago(days));
    await chat(id, ago(days, -1), [
      [x[from], "Chào bạn, mình thấy hai đứa khá hợp nhau về giờ giấc"],
      [x[to], "Chào bạn! Mình cũng thấy vậy, bạn định chuyển khi nào?"],
    ], [x[from], x[to]]);
  }

  // Một cuộc chat có tin nhắn rủi ro + cờ trong hàng chờ "Cảnh báo rủi ro".
  const risky = await invite(x[19], x[21], "accepted", ago(3), ago(2, 22));
  const riskyMessage = await chat(risky, ago(2, 20), [
    [x[21], "Chào bạn, phòng bạn đăng còn trống không?"],
    [x[19], "Còn nhưng nhiều người hỏi lắm. Bạn chuyển cọc trước 2 triệu qua stk để giữ chỗ nhé, chỉ còn hôm nay thôi"],
  ], [x[19]]);
  await tx.run(
    "INSERT INTO risk_flags(id,kind,ref_id,level,reasons,source,reviewed,created) VALUES(?,?,?,?,?,?,0,?)",
    uid(), "message", riskyMessage, "high",
    JSON.stringify(["Yêu cầu chuyển tiền cọc trước khi xem phòng", "Tạo áp lực thời gian: \"chỉ còn hôm nay\""]),
    "rules", ago(2, 20),
  );
  if (o.scamListingId) {
    await tx.run(
      "INSERT INTO risk_flags(id,kind,ref_id,level,reasons,source,reviewed,created) VALUES(?,?,?,?,?,?,0,?)",
      uid(), "listing", o.scamListingId, "high",
      JSON.stringify(["Yêu cầu chuyển cọc giữ chỗ qua số tài khoản", "Giá thấp bất thường so với khu vực", "Tạo áp lực thời gian"]),
      "rules", ago(1),
    );
  }
  await tx.run(
    "INSERT INTO reports(id,reporter_id,reported_id,reason,created,status) VALUES(?,?,?,?,?,?)",
    uid(), x[21], x[19], "Đòi chuyển cọc trước khi cho xem phòng, nghi lừa đảo.", ago(2, 18), "open",
  );

  return counts;
}
