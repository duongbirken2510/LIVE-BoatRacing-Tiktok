/**
 * 23 Chặng đua sông nước khắp Bắc - Trung - Tây Nguyên - Nam Bộ (Hỗ trợ Song Ngữ Tiếng Việt & English Global Live).
 * Mỗi chặng gắn với 1 tỉnh "sân nhà" (+10% tốc độ) và dùng bộ ảnh mặt sông + bờ thật liền mạch (`anh`).
 */
export type AnhSong =
  | 'cai-rang'
  | 'thap-muoi'
  | 'tra-su'
  | 'co-chien'
  | 'dat-mui'
  | 'trang-an'
  | 'song-huong'
  | 'song-han'
  | 'ha-long'
  | 'song-sai-gon';

export interface Chang {
  id: string;
  ten: string;
  tenEn: string;
  anh: AnhSong;
  locMau?: string;
  goi: string[];
  sao: 1 | 2 | 3;
  nha: string;
  nuoc: [string, string];
  bo: [string, string];
}

export const CHANG: Chang[] = [
  // ---------- Miền Tây & Đông Nam Bộ ----------
  { id: 'cai-rang', ten: 'Chợ nổi Cái Răng', tenEn: 'Cai Rang Floating Market', anh: 'cai-rang', goi: ['Cái Răng', 'chợ nổi', 'cai rang'], sao: 3, nha: 'can-tho', nuoc: ['#b98a52', '#8f6436'], bo: ['#7a5a35', '#5f7d3a'] },
  { id: 'thap-muoi', ten: 'Đồng sen Tháp Mười', tenEn: 'Thap Muoi Lotus Fields', anh: 'thap-muoi', goi: ['Tháp Mười', 'đồng sen', 'thap muoi'], sao: 2, nha: 'dong-thap', nuoc: ['#3f9c94', '#2c7a74'], bo: ['#6f5a3a', '#6fae45'] },
  { id: 'tra-su', ten: 'Rừng tràm Trà Sư', tenEn: 'Tra Su Melaleuca Forest', anh: 'tra-su', goi: ['Trà Sư', 'rừng tràm', 'tra su'], sao: 2, nha: 'an-giang', nuoc: ['#4f8c5a', '#38704a'], bo: ['#5b4a30', '#3f7a35'] },
  { id: 'co-chien', ten: 'Sông Cổ Chiên', tenEn: 'Co Chien Mekong River', anh: 'co-chien', goi: ['Cổ Chiên', 'co chien'], sao: 2, nha: 'vinh-long', nuoc: ['#8f8a55', '#6e6a3e'], bo: ['#76603b', '#5f8f3a'] },
  { id: 'dat-mui', ten: 'Rừng đước Đất Mũi', tenEn: 'Dat Mui Mangrove Cape', anh: 'dat-mui', goi: ['Đất Mũi', 'rừng đước', 'dat mui'], sao: 3, nha: 'ca-mau', nuoc: ['#9a7a4e', '#755a35'], bo: ['#4d3d28', '#35552c'] },
  { id: 'song-sai-gon', ten: 'Sông Sài Gòn', tenEn: 'Saigon River Skyline', anh: 'song-sai-gon', goi: ['Sông Sài Gòn', 'Bến Bạch Đằng', 'saigon river'], sao: 2, nha: 'hcm', nuoc: ['#4a7f95', '#355f75'], bo: ['#7d7d7d', '#5a8a48'] },
  { id: 'song-dong-nai', ten: 'Sông Đồng Nai', tenEn: 'Dong Nai River', anh: 'song-han', locMau: 'hue-rotate(-12deg) saturate(1.08)', goi: ['Sông Đồng Nai', 'Cù lao Phố', 'dong nai river'], sao: 1, nha: 'dong-nai', nuoc: ['#397c9e', '#265c78'], bo: ['#6e7b68', '#4f8a48'] },
  { id: 'vam-co', ten: 'Sông Vàm Cỏ Đông', tenEn: 'Vam Co Dong River', anh: 'co-chien', locMau: 'hue-rotate(14deg) saturate(1.08)', goi: ['Vàm Cỏ', 'vam co'], sao: 1, nha: 'tay-ninh', nuoc: ['#6d8a55', '#4e6a3e'], bo: ['#68603b', '#528538'] },

  // ---------- Miền Bắc ----------
  { id: 'song-hong', ten: 'Sông Hồng Thăng Long', tenEn: 'Red River Thang Long', anh: 'song-sai-gon', locMau: 'sepia(0.18) saturate(1.15)', goi: ['Sông Hồng', 'Thăng Long', 'red river'], sao: 3, nha: 'ha-noi', nuoc: ['#a46f52', '#7d5038'], bo: ['#7a5c46', '#587f42'] },
  { id: 'ha-long', ten: 'Vịnh Hạ Long', tenEn: 'Ha Long Heritage Bay', anh: 'ha-long', goi: ['Hạ Long', 'ha long'], sao: 3, nha: 'quang-ninh', nuoc: ['#2f9a9a', '#1f7a80'], bo: ['#5a6a5a', '#4a7a4a'] },
  { id: 'bach-dang', ten: 'Sông Bạch Đằng', tenEn: 'Historic Bach Dang River', anh: 'ha-long', locMau: 'hue-rotate(-14deg) brightness(0.97)', goi: ['Bạch Đằng', 'Sông Cấm', 'bach dang'], sao: 3, nha: 'hai-phong', nuoc: ['#2a889e', '#1c6578'], bo: ['#5a6868', '#46754e'] },
  { id: 'trang-an', ten: 'Non nước Tràng An', tenEn: 'Trang An Karst Valley', anh: 'trang-an', goi: ['Tràng An', 'Hoa Lư', 'trang an'], sao: 2, nha: 'ninh-binh', nuoc: ['#3e9a86', '#2a7666'], bo: ['#556b4a', '#4f8a45'] },
  { id: 'song-cau', ten: 'Sông Cầu Quan Họ', tenEn: 'Cau River Quan Ho', anh: 'song-huong', locMau: 'hue-rotate(12deg) saturate(1.08)', goi: ['Sông Cầu', 'Quan Họ', 'cau river'], sao: 1, nha: 'bac-ninh', nuoc: ['#3f8fa0', '#2c6f82'], bo: ['#746a4a', '#5f8f45'] },
  { id: 'bach-hac', ten: 'Ngã ba Bạch Hạc', tenEn: 'Bach Hac Three-River Confluence', anh: 'trang-an', locMau: 'hue-rotate(-16deg)', goi: ['Bạch Hạc', 'Sông Lô', 'bach hac'], sao: 2, nha: 'phu-tho', nuoc: ['#3d8c96', '#296870'], bo: ['#5d684a', '#4c8244'] },

  // ---------- Miền Trung & Tây Nguyên ----------
  { id: 'song-ma', ten: 'Sông Mã Hàm Rồng', tenEn: 'Ma River Ham Rong', anh: 'trang-an', locMau: 'sepia(0.14) saturate(1.1)', goi: ['Sông Mã', 'Hàm Rồng', 'ma river'], sao: 2, nha: 'thanh-hoa', nuoc: ['#5e8a72', '#426854'], bo: ['#686348', '#528040'] },
  { id: 'song-lam', ten: 'Sông Lam Xứ Nghệ', tenEn: 'Lam River Nghe An', anh: 'song-huong', locMau: 'hue-rotate(-18deg) saturate(1.12)', goi: ['Sông Lam', 'lam river'], sao: 2, nha: 'nghe-an', nuoc: ['#2f8688', '#206466'], bo: ['#6c6648', '#528844'] },
  { id: 'nhat-le', ten: 'Sông Nhật Lệ', tenEn: 'Nhat Le Crystal River', anh: 'song-han', locMau: 'hue-rotate(-8deg) brightness(1.03)', goi: ['Nhật Lệ', 'Phong Nha', 'nhat le'], sao: 2, nha: 'quang-tri', nuoc: ['#2f8cb0', '#206a88'], bo: ['#767a6e', '#52884a'] },
  { id: 'song-huong', ten: 'Sông Hương Cố Đô', tenEn: 'Perfume River Imperial Hue', anh: 'song-huong', goi: ['Sông Hương', 'perfume river'], sao: 2, nha: 'hue', nuoc: ['#3f86a0', '#2c6a82'], bo: ['#7a6a4a', '#5f8f45'] },
  { id: 'song-han', ten: 'Sông Hàn Cầu Rồng', tenEn: 'Han River Dragon Bridge', anh: 'song-han', goi: ['Sông Hàn', 'Cầu Rồng', 'han river'], sao: 2, nha: 'da-nang', nuoc: ['#2f7fb0', '#22628c'], bo: ['#8a8a8a', '#5a8f4a'] },
  { id: 'thi-nai', ten: 'Đầm Thị Nại Quy Nhơn', tenEn: 'Thi Nai Lagoon Quy Nhon', anh: 'ha-long', locMau: 'hue-rotate(10deg) saturate(1.1)', goi: ['Thị Nại', 'Quy Nhơn', 'thi nai'], sao: 2, nha: 'gia-lai', nuoc: ['#2a96a8', '#1d7080'], bo: ['#5e6c5a', '#4c7c4a'] },
  { id: 'nha-trang', ten: 'Vịnh Nha Trang', tenEn: 'Nha Trang Ocean Bay', anh: 'ha-long', locMau: 'hue-rotate(18deg) saturate(1.18)', goi: ['Nha Trang', 'Vịnh Nha Trang'], sao: 3, nha: 'khanh-hoa', nuoc: ['#1ea0b8', '#14788c'], bo: ['#5a6e64', '#488050'] },
  { id: 'xuan-huong', ten: 'Hồ Xuân Hương Đà Lạt', tenEn: 'Xuan Huong Lake Da Lat', anh: 'thap-muoi', locMau: 'hue-rotate(22deg) saturate(0.95)', goi: ['Xuân Hương', 'Hồ Xuân Hương', 'xuan huong'], sao: 2, nha: 'lam-dong', nuoc: ['#3b869c', '#286478'], bo: ['#5c6448', '#4c8452'] },
  { id: 'ho-lak', ten: 'Hồ Lắk Đại Ngàn', tenEn: 'Lak Highland Lake', anh: 'tra-su', locMau: 'hue-rotate(-14deg) saturate(1.08)', goi: ['Hồ Lắk', 'Sêrêpốk', 'lak lake'], sao: 2, nha: 'dak-lak', nuoc: ['#468468', '#30644e'], bo: ['#5c4c34', '#40783c'] },
];

export const CHANG_BY_ID = new Map(CHANG.map((c) => [c.id, c]));
export const saoText = (n: number) => '★'.repeat(n);
export const tenChangTheoNgonNgu = (c: { ten: string; tenEn?: string }, lang: 'vi' | 'en' = 'vi') =>
  lang === 'en' && c.tenEn ? c.tenEn : c.ten;
