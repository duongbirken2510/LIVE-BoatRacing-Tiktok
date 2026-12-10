/** Kiểm tra tự động toàn bộ lõi luật chơi, lá chắn chính sách & Protobuf v2.1: npx tsx src/game/dua.check.ts */
import { Image, User, WebcastChatMessage } from 'tiktok-live-connector/dist/types/tiktok-schema';
import { DuaGhe } from './dua';
import { GAME } from './config';
import { CHANG } from './chang';
import { timTinh, TINH, SO_TINH } from './tinh';
import { containsBanned, isRudeName, sanitizeViewerNickname } from '../live/bannedWords';
import { isSyntheticTestAccount, safeDisplayName, speakableName } from '../live/names';
import {
  extractTikTokAvatarUrl,
  extractTikTokNickname,
  extractTikTokUserId,
} from '../live/tiktokUserExtractor';
import {
  VN_PHONE_FAKE_LIST,
  normalizeVnPhoneInput,
  sanitizeTiktokHandle,
  validateVnZaloPhone,
} from '../live/phoneValidator';

let loi = 0;
const ok = (dk: boolean, mo: string) => {
  if (!dk) {
    loi++;
    console.log('✗', mo);
  } else console.log('✓', mo);
};

// ---------- 1. Nhận diện 34 tỉnh, đảo tiền tiêu & chống bắt nhầm dấu ----------
ok(SO_TINH === 34, 'Đủ 34 tỉnh thành sau sắp xếp');
ok(new Set(TINH.map((t) => t.ngan)).size === 34, '34 mã cờ đuôi ghe không trùng');
ok(CHANG.length >= 23, `Đủ ${CHANG.length} chặng sông khắp Bắc - Trung - Nam (có song ngữ tenEn)`);
ok(CHANG.every((c) => Boolean(c.tenEn && c.tenEn.length > 3)), 'Tất cả 23 chặng sông đều có tên tiếng Anh');

const cases: [string, string | null][] = [
  ['cần thơ', 'can-tho'],
  ['CẦN THƠ ƠI', 'can-tho'],
  ['ct', 'can-tho'],
  ['ghe Bến Tre đâu', 'vinh-long'],
  ['sài gòn', 'hcm'],
  ['tp.hcm', 'hcm'],
  ['TPHCM', 'hcm'],
  ['hcm', 'hcm'],
  ['ha noi', 'ha-noi'],
  ['Huế', 'hue'],
  ['chào chị Huệ nha', null], // Xét dấu trước: "Huệ" KHÔNG bị bắt nhầm thành "Huế"
  ['sơn là đẹp lắm', null], // Không bắt nhầm thành "Sơn La"
  ['Hoàng Sa thân yêu', 'da-nang'], // Đảo tiền tiêu Tổ quốc
  ['Quần đảo Trường Sa', 'khanh-hoa'],
  ['Phú Quốc ơi', 'an-giang'],
  ['Côn Đảo cố lên', 'hcm'],
  ['Lý Sơn', 'quang-ngai'],
  ['Đồng Tháp', 'dong-thap'],
  ['dong nai', 'dong-nai'],
  ['đắk lắk', 'dak-lak'],
  ['Kiên Giang', 'an-giang'],
  ['bình dương', 'hcm'],
  ['quảng nam', 'da-nang'],
  ['ct ơi vô', null],
  ['live hay quá', null],
];
for (const [c, id] of cases) ok(timTinh(c) === id, `"${c}" -> ${id} (được ${timTinh(c)})`);

// ---------- 2. Lá chắn OCR chống spam cờ bạc, link, SĐT 10 số & tên tục ----------
ok(isRudeName('đ.ị.t_mẹ') && isRudeName('l0n_to') && isRudeName('djtme123'), 'Chặn triệt để tên tục lách chữ (l0n, đ.ị.t, djtme)');
ok(!isRudeName('Minh Tuấn') && !isRudeName('Bé Na 🌸') && !isRudeName('Hoàng Long'), 'Không chặn nhầm tên người xem bình thường');
ok(speakableName('djt.me.99') === 'bạn' && safeDisplayName('l0n_xinh', 'djt123') === 'Tay chèo', 'Đổi tên nhạy cảm về tên an toàn (VI)');
ok(speakableName('djt.me.99', 'en') === 'friend' && safeDisplayName('l0n_xinh', 'djt123', 'en') === 'Rower', 'Đổi tên nhạy cảm về tên an toàn (EN)');
ok(
  containsBanned('88kubet tặng 100k') &&
    containsBanned('789bet.vip') &&
    containsBanned('sunwin nổ hũ') &&
    containsBanned('add zalo.me/0988123456'),
  'Chặn triệt để thương hiệu cờ bạc gắn số đầu (88kubet, 789bet, sunwin) & link điều hướng'
);
ok(
  sanitizeViewerNickname('88Kubet_Vip', 'Tay chèo') === 'Tay chèo' &&
    sanitizeViewerNickname('ShopGame.vip', 'Tay chèo') === 'Tay chèo' &&
    !sanitizeViewerNickname('Tuấn 0912345678', 'Tay chèo').includes('0912345678'),
  'sanitizeViewerNickname khóa sạch tên nick quảng cáo web cờ bạc, tên miền .vip & che SĐT 10 số'
);
ok(
  isSyntheticTestAccount('test_sim_99', '[AI] Lan Mẫu') && !isSyntheticTestAccount('minhtuan.official', 'Minh Tuấn'),
  'Nhận diện chuẩn tài khoản giả lập [AI] để không lưu nhầm vào Bảng Vàng thật'
);

// ---------- 3. Một vòng đua, bảo lưu quà/tim & đổi quê sau 45s ----------
let now = 1_000_000;
const g = new DuaGhe(now);
ok(g.phase === 'chuyen' && g.vong === 1, 'Mở màn giới thiệu chặng, vòng 1');
now += GAME.chuyenSec * 1000 + 10;
g.tick(now);
ok(g.phase === 'dua', 'Hết giới thiệu thì vào đua');

g.chat({ id: 'a', name: 'An', avatar: 'https://p16-sign-sg.tiktokcdn.com/a.jpeg', comment: 'cần thơ' }, now);
g.chat({ id: 'b', name: 'Bình', avatar: 'https://p16-sign-sg.tiktokcdn.com/b.jpeg', comment: 'an giang' }, now);
g.chat({ id: 'c', name: 'Chi', comment: 'Cần Thơ' }, now);
g.chat({ id: 'a', name: 'An', comment: 'an giang' }, now); // chưa đủ 45s: không đổi ghe
ok(g.ghe.get('can-tho')!.nguoi === 2 && g.ghe.get('an-giang')!.nguoi === 1, 'Gõ tỉnh liên tiếp dưới 45s giữ nguyên ghe');
ok(
  g.view(now).benChoItems.some((item) => item.avatar.includes('tiktokcdn.com')),
  'Truyền dẫn Avatar thật của khán giả lên Bến Chờ'
);

// Sau 46 giây: người xem muốn đổi lại quê thật thì đổi được
g.chat({ id: 'c', name: 'Chi', comment: 'hà nội' }, now + 46_000);
ok(g.ghe.get('can-tho')!.nguoi === 1 && g.ghe.get('ha-noi')!.nguoi === 1, 'Sau 45s cho phép chuyển sang ghe quê thật');

// Khách chưa lên ghe thả tim + tặng quà: chưa tạo ghe ngay, nhưng gõ quê sau được cộng bù đủ!
g.tim('khach_moi', 40, now);
g.qua({ id: 'khach_moi', name: 'Khách VIP', gift: 'Bó hoa', count: 1, coins: 30 }, now);
ok(!g.ghe.has('dong-thap'), 'Người chưa lên ghe thả tim/quà chưa tự sinh ghe ma');
g.chat({ id: 'khach_moi', name: 'Khách VIP', comment: 'Đồng Tháp' }, now + 1000);
ok(
  g.ghe.get('dong-thap')!.m >= 40 && g.ghe.get('dong-thap')!.tangTocDen > now + 1000,
  'Khách gõ tên tỉnh sau được cộng bù đủ 40 tim + giây tăng tốc quà bảo lưu'
);

// Thả tim + quà đẩy ghe
g.tim('a', 60, now + 1500);
g.tim('b', 10, now + 1500);
const truoc = g.ghe.get('an-giang')!.m;
g.qua({ id: 'b', name: 'Bình', gift: 'Rose', count: 1, coins: 5 }, now + 1500);
for (let i = 1; i <= 8; i++) g.tick(now + 1500 + i * 250);
ok(g.ghe.get('an-giang')!.m - truoc > GAME.tangTocMet * 1.5, 'Quà làm ghe bứt tốc mạnh');

// Lên cấp ghe
for (let i = 0; i < 6; i++) {
  g.chat(
    { id: `x${i}`, name: `X${i}`, avatar: `https://p16-sign-sg.tiktokcdn.com/x${i}.jpeg`, comment: 'cà mau' },
    now + 3500
  );
}
ok(g.ghe.get('ca-mau')!.cap === 1, 'Đủ 5 người lên cấp Ghe Rồng');

// Chạy hết vòng -> Kết quả (kiểm tra Hold-for-Voice) -> Sắc phong -> Chọn sông
now += 4000;
const evs: string[] = [];
while (g.phase === 'dua') {
  now += 250;
  if (Math.random() < 0.3) g.tim(['a', 'b', 'x1'][Math.floor(Math.random() * 3)], 5, now);
  g.tick(now);
  evs.push(...g.lay().map((e) => e.t));
}
ok(evs.includes('nuocRut'), 'Có giai đoạn Nước rút');
ok(['caChep', 'sucRong', 'songHep', 'senNo'].some((t) => evs.includes(t)), 'Có sự kiện ngẫu nhiên giữa vòng');
ok(
  g.phase === 'ketQua' && evs.includes('ketQua') && evs.includes('thang') && evs.includes('luuTayCheo'),
  'Hết giờ chốt kết quả, bảng vàng & lưu tay chèo'
);

now += GAME.ketQuaSec * 1000 + 100;
g.tick(now, true); // MC đang đọc dở câu chiến thắng -> giữ màn hình Kết quả không cắt ngang!
ok(g.phase === 'ketQua', 'Hold-for-Voice giữ nguyên màn hình Kết quả khi MC đang đọc dở câu');
g.tick(now, false); // MC vừa đọc xong -> chuyển mượt sang Sắc Phong
ok(
  g.phase === 'sacPhong' && !!g.view(now).sacPhong?.capTronDoi && !!g.view(now).sacPhong?.avatar,
  'Sắc phong hiển thị cả Cấp bậc Thủy Thủ Trọn Đời & Avatar thật của MVP'
);

now += GAME.sacPhongSec * 1000 + 10;
g.tick(now);
ok(g.phase === 'chonSong', 'Mở bầu chọn sông vòng sau');
const ds = g.view(now).chonSong!.ds;
ok(ds.length === 3 && ds.every((d) => d.id !== g.chang.id), '3 sông ứng cử không trùng sông vừa đua');
g.chat({ id: 'a', name: 'An', comment: ds[2].goi }, now);
ok(g.view(now).chonSong!.ds[2].phieu === 1, 'Gõ tên sông tính phiếu bầu');

// ---------- 4. Chống "Ghe ma" khi tay chèo rời phòng quá 6 phút ----------
now += 7 * 60_000;
g.vongMoi(now);
ok(g.ghe.get('ca-mau')!.nguoi === 0 && g.ghe.get('ca-mau')!.cap === 0, 'Tay chèo treo máy > 6 phút tự động tạm nghỉ, xóa biên chế ghe ma');
g.tim('x0', 5, now + 5000);
ok(g.ghe.get('ca-mau')!.nguoi === 1, 'Tay chèo cũ thả tim tự kích hoạt lại vào ghe quê');

// ---------- 5. Chế độ Lễ Thu Quân Hạ Thủy (Tắt Live chào tạm biệt) ----------
g.tatLive(now + 6000);
ok(g.phase === 'nghiLive' && !!g.view(now + 6000).nghiLive, 'Chế độ Lễ Thu Quân Hạ Thủy hoạt động chuẩn');

// ---------- 6. Kiểm thử v2.1: Thủy Triều 200 Tim ×2, 3 Chia Sẻ +15m, Lời Chúc An Toàn, Đội Mẫu [AI] & Song Ngữ ----------
let t2 = 5_000_000;
const g2 = new DuaGhe(t2);
g2.liveLang = 'en';
g2.setBotSim(true, t2);
t2 += GAME.chuyenSec * 1000 + 50;
g2.tick(t2);
ok(g2.phase === 'dua' && g2.view(t2).soDangDua === 4, 'Khi phòng trống & bật BotSim: tự hạ thủy 4 đội ghe mẫu [AI]');
ok(g2.view(t2).ghe.every((b) => b.isAiOnly), 'Tất cả ghe mẫu đều gắn cờ isAiOnly minh bạch');

// Khán giả thật vừa gõ tỉnh + lời chúc thi cử -> Đội [AI] nhường sân 0.0s ngay lập tức!
g2.chat(
  {
    id: 'real_student',
    name: 'Minh Khoa',
    avatar: 'https://p16-sign-sg.tiktokcdn.com/khoa.webp',
    comment: 'Cần Thơ chúc các sĩ tử thi đậu đại học điểm cao!',
  },
  t2 + 200
);
g2.tick(t2 + 250);
const evs2 = g2.lay();
ok(
  ![...g2.nguoi.keys()].some((k) => k.startsWith('ai_')) && g2.view(t2 + 250).soDangDua === 1,
  '0.0s Preemption: Khán giả thật vừa lên ghe là toàn bộ đội mẫu [AI] rút khỏi sông ngay lập tức'
);
ok(
  evs2.some((e) => e.t === 'chucPhuc' && e.topic === 'exam'),
  'Phân loại chuẩn chủ đề lời chúc thi cử (exam) sang mẫu chúc phúc an toàn'
);

// Đủ 200 tim cộng đồng -> kích hoạt Đại Thủy Triều x2 tốc độ!
const mBeforeTide = g2.ghe.get('can-tho')!.m;
g2.tim('real_student', 200, t2 + 500);
const tideEvs = g2.lay();
ok(
  g2.view(t2 + 500).thuyTrieu && tideEvs.some((e) => e.t === 'thuyTrieu'),
  'Đủ 200 tim cộng đồng kích hoạt Đại Thủy Triều ×2 tốc độ toàn sông'
);
const mBeforeDoubleTap = g2.ghe.get('can-tho')!.m;
g2.tim('real_student', 10, t2 + 600);
g2.tick(t2 + 600);
ok(
  g2.ghe.get('can-tho')!.m - mBeforeDoubleTap >= 20 && mBeforeDoubleTap > mBeforeTide,
  'Trong thời gian Đại Thủy Triều, mỗi nhịp thả tim được nhân đôi quãng đường (≥ 2× mét)'
);

// Đủ 3 lượt chia sẻ -> Pháo hoa cộng +15m toàn đoàn!
const mBeforeShare = g2.ghe.get('can-tho')!.m;
g2.share({ id: 'sh1', name: 'Alice' }, t2 + 700);
g2.share({ id: 'sh2', name: 'Bob' }, t2 + 800);
g2.share({ id: 'sh3', name: 'Charlie' }, t2 + 900);
const shareEvs = g2.lay();
ok(
  Math.round(g2.ghe.get('can-tho')!.m - mBeforeShare) >= GAME.chiaSeMet &&
    shareEvs.some((e) => e.t === 'chiaSeThuong'),
  'Đủ 3 lượt chia sẻ kích hoạt Pháo hoa tiếp lửa +15m cho đoàn ghe đang đua'
);
g2.tick(t2 + 3500); // sau khi banner Thủy Triều hết hạn (2.6s), banner Share Fireworks hiển thị tiếp
ok(
  Boolean(g2.view(t2 + 3500).banner?.tieuDe.includes('SHARE FIREWORKS')),
  'Chế độ liveLang = "en" hiển thị chuẩn thông báo tiếng Anh 100%'
);

// ---------- 7. Kiểm thử hồi quy Nhị Phân Protobuf TikTok (`WebcastChatMessage.encode` / `.decode`) ----------
const gProto = new DuaGhe(9_000_000);
gProto.tick(9_000_000 + GAME.chuyenSec * 1000 + 50);
const protoViewers = [
  { uid: '71001', uniqueId: 'anh.ba.mien.tay', nickname: 'Anh Ba Miền Tây', comment: 'Cần Thơ cố lên', pic: 'https://p16-sign-sg.tiktokcdn.com/u1.jpeg' },
  { uid: '71002', uniqueId: 'hoa.sen.thap.muoi', nickname: 'Hoa Sen Tháp Mười', comment: 'Đồng Tháp ơi', pic: 'https://p16-sign-sg.tiktokcdn.com/u2.jpeg' },
  { uid: '71003', uniqueId: 'bien.xanh.da.nang', nickname: 'Biển Xanh Đà Nẵng', comment: 'Hoàng Sa thân yêu', pic: 'https://p16-sign-sg.tiktokcdn.com/u3.jpeg' },
  { uid: '71004', uniqueId: 'pho.co.ha.noi', nickname: 'Phố Cổ Hà Nội', comment: 'Hà Nội tiến lên', pic: 'https://p16-sign-sg.tiktokcdn.com/u4.jpeg' },
];
for (let i = 0; i < protoViewers.length; i++) {
  const pv = protoViewers[i];
  const baseUser = {
    ...User.decode(new Uint8Array(0)),
    id: pv.uid,
    uniqueId: pv.uniqueId,
    nickname: pv.nickname,
    profilePicture: { ...Image.decode(new Uint8Array(0)), urls: [pv.pic] },
  };
  const baseMsg = {
    ...WebcastChatMessage.decode(new Uint8Array(0)),
    comment: pv.comment,
    user: baseUser,
  };
  const wireBytes = WebcastChatMessage.encode(baseMsg).finish();
  const decoded = WebcastChatMessage.decode(wireBytes);
  const uid = extractTikTokUserId(decoded);
  const nick = sanitizeViewerNickname(extractTikTokNickname(decoded, 'Tay chèo'), 'Tay chèo');
  const avatar = extractTikTokAvatarUrl(decoded, false);
  gProto.chat({ id: uid, name: nick, avatar, comment: decoded.comment }, 9_010_000 + i * 100);
}
gProto.tick(9_011_000);
ok(
  gProto.nguoi.size === 4 && gProto.view(9_011_000).soDangDua === 4 && !gProto.nguoi.has('guest'),
  'Giải mã nhị phân WebcastChatMessage Protobuf tách đúng 4 khán giả thật trên 4 ghe tỉnh riêng biệt (0% gộp nhầm "guest")'
);

// ---------- 8. Kiểm thử v2.2: Cổng Kích Hoạt SĐT Zalo Miễn Phí Vĩnh Viễn (FREE_0D) ----------
ok(validateVnZaloPhone('0908123456').valid && validateVnZaloPhone('0908123456').cleanPhone === '0908123456', 'Chấp nhận SĐT Zalo VN hợp lệ đầu 09');
ok(validateVnZaloPhone('+84 384-567-891').valid && normalizeVnPhoneInput('+84 384-567-891') === '0384567891', 'Chuẩn hóa đầu +84 sang 0x hợp lệ');
ok(!validateVnZaloPhone('0999999999').valid && !validateVnZaloPhone('0388888888').valid, 'Chặn SĐT lặp 7 số cuối (0999999999, 0388888888)');
ok(!validateVnZaloPhone('0123456789').valid && !validateVnZaloPhone('0912345').valid, 'Chặn SĐT sai đầu mạng hoặc không đủ 10 số');
ok(
  VN_PHONE_FAKE_LIST.size === 10 &&
    Array.from(VN_PHONE_FAKE_LIST).every((fake) => !validateVnZaloPhone(fake).valid),
  'Chặn đủ 10 số sảnh ảo (0912345678, 0987654321, ...)'
);
ok(sanitizeTiktokHandle('@@duong.birken ') === 'duong.birken', 'Chuẩn hóa @username TikTok an toàn');

console.log(loi ? `\n${loi} lỗi` : '\n✅ Tất cả bài kiểm thử v2.2.0 đều ĐẠT 100%!');
process.exit(loi ? 1 : 0);
