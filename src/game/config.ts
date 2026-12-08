import type { LiveLang } from '../live/types';

/**
 * Cấu hình số liệu, thanh sức mạnh cộng đồng (200 Tim Thủy Triều x2 & 3 Chia Sẻ),
 * cấp bậc Thủy Thủ Trọn Đời và kho lời bình luận song ngữ (VI / EN) chuẩn an toàn TikTok LIVE.
 */
type F1 = (a: string) => string;
type F2 = (a: string, b: string) => string;
type F3 = (a: string, b: string, c: string) => string;

export const GAME = {
  tieuDeMacDinh: 'ĐUA GHE',
  tieuDePhu: 'VIỆT NAM',
  tieuDeMacDinhEn: 'DRAGON BOAT',
  tieuDePhuEn: 'VIETNAM LIVE',
  defaultChannelName: 'Đua Ghe Việt Nam',
  defaultChannelNameEn: 'Vietnam Dragon Boat Live',

  // ---------- Nhịp một vòng (giây) ----------
  chuyenSec: 4,
  duaSec: 150, // mặc định 2p30s (chỉnh nóng từ 60s -> 360s)
  nuocRutSec: 30,
  ketQuaSec: 9,
  sacPhongSec: 6,
  chonSongSec: 10,
  changNghi: 4,

  // ---------- Thanh Sức Mạnh Cộng Đồng (Viral Hooks 100% Policy-Safe) ----------
  thuyTrieuTimTarget: 200, // Đủ 200 tim cộng đồng -> Đại Thủy Triều x2 tốc độ toàn sông 15 giây!
  thuyTrieuGiay: 15,
  thuyTrieuHeSo: 2.0,
  chiaSeTarget: 3, // Đủ 3 lượt chia sẻ -> Pháo hoa tiếp lửa +15m cho mọi ghe đang đua!
  chiaSeMet: 15,

  // ---------- Chèo, Hò reo & Quản lý đội ghe ----------
  metMoiTim: 1,
  metMoiHo: 3,
  hoCooldownMs: 8_000,
  troiGiay: 0.6,
  sanNha: 1.1,
  capThuong: [0, 0.05, 0.1, 0.15],
  capNguoi: [0, 5, 15, 30],
  tenCap: ['Thuyền Đua', 'Ghe Rồng', 'Ghe Rồng Hào Quang', 'Rồng Vàng'],
  tenCapEn: ['Racing Skiff', 'Dragon Boat', 'Radiant Dragon', 'Golden Dragon'],
  nghiDuaSauMs: 5 * 60_000,
  nghiNguoiSauMs: 6 * 60_000,
  doiGheSauMs: 45_000,
  treoTimMax: 150,
  treoHetHanMs: 10 * 60_000,
  soLan: 6,
  soDuoi: 8,

  // ---------- Quà: ghe tăng tốc ----------
  tangTocGiay: [
    [1, 2],
    [5, 3],
    [10, 4],
    [30, 6],
    [99, 9],
    [299, 15],
    [999, 25],
    [4999, 40],
  ] as [number, number][],
  tangTocMaxSec: 60,
  tangTocMet: 8,
  quaLonXu: 99,

  // ---------- Sự kiện ngẫu nhiên giữa vòng ----------
  suKienSau: [9, 14] as [number, number],
  caChepGiay: 10,
  caChepTim: (soNguoi: number) => Math.min(80, 12 + soNguoi * 3),
  vuMonToiDa: 140,
  sucRongGiay: 20,
  sucRongHeSo: 1.2,
  songHepGiay: 12,
  songHepHeSo: 0.8,
  senNoGiay: 10,
  senNoHeSo: 2,
  daiChienCach: 25,

  // ---------- Danh hiệu trong vòng & Cấp bậc Thủy Thủ Trọn Đời ----------
  danhHieu: [
    [0, 'Tay chèo mới'],
    [50, 'Tay chèo cứng'],
    [150, 'Tay chèo thép'],
    [400, 'Tay chèo huyền thoại'],
  ] as [number, string][],
  danhHieuEn: [
    [0, 'Rookie Rower'],
    [50, 'Seasoned Rower'],
    [150, 'Iron Paddle'],
    [400, 'Legendary Captain'],
  ] as [number, string][],

  capTronDoi: [
    [0, '⚓ Cấp 1 · Tân Binh'],
    [200, '🚣 Cấp 2 · Thủy Thủ Cứng'],
    [800, '🔱 Cấp 3 · Kiện Tướng'],
    [2500, '🐉 Cấp 4 · Đô Đốc Ghe Rồng'],
    [7000, '👑 Cấp 5 · Thủy Thần'],
  ] as [number, string][],
  capTronDoiEn: [
    [0, '⚓ Lv.1 · Cadet'],
    [200, '🚣 Lv.2 · Sailor'],
    [800, '🔱 Lv.3 · Champion'],
    [2500, '🐉 Lv.4 · Dragon Admiral'],
    [7000, '👑 Lv.5 · River Deity'],
  ] as [number, string][],

  // ---------- Khẩu hiệu đầu trang ----------
  khauHieu: [
    () => 'Gõ tên tỉnh để hạ thủy ghe quê bạn',
    () => 'Gõ Hoàng Sa, Trường Sa, Phú Quốc đều lên đúng ghe!',
    (dau: string) => (dau ? `${dau} đang dẫn đầu · Quê bạn hạng mấy?` : 'Ghe quê bạn đâu rồi?'),
    (_dau: string, so: number) => `${so} tỉnh đang đua · còn ${34 - so} tỉnh chưa hạ thủy!`,
  ],
  khauHieuEn: [
    () => 'Type any Vietnam province in chat to board your boat!',
    () => 'Tap Hearts ♥ to row · Reach 200 Hearts for 2× Tidal Surge!',
    (dau: string) => (dau ? `${dau} leads the river · Where is your team?` : 'Which province will take the crown?'),
    (_dau: string, so: number) => `${so} boats racing live · ${34 - so} provinces waiting at the dock!`,
  ],

  hoChe: ['Hò dô!', 'Tới luôn!', 'Chèo mạnh!', 'Lẹ tay nghen!', 'Cố lên quê ơi!', 'Bứt tốc!', 'Vượt mặt luôn!', 'Hò dô ta!'],
  hoCheEn: ['Row hard!', 'Full speed!', 'Let’s go!', 'Push forward!', 'Overtake!', 'Dragon power!', 'Keep paddling!', 'Heave-ho!'],

  // ---------- Lời chào & cảm ơn (Chuẩn ASR Cadence >= 32s chống spam) ----------
  greetEveryMs: 12_000,
  namesPerGreeting: 3,
  greeting: (names: string, channel = 'Đua Ghe Việt Nam', lang: LiveLang = 'vi') =>
    lang === 'en'
      ? `Welcome ${names} to ${channel}! Type a Vietnam province name in chat to jump aboard and tap hearts to row!`
      : `Chào mừng ${names} đến với ${channel}! Gõ tên tỉnh quê mình để xuống ghe chèo nha!`,
  giftThanksCooldownMs: 18_000,
  bigGiftCoins: 99,
  shareReminderEveryMs: 5 * 60_000,
  idleCommentaryEveryMs: 32_000, // >= 32s theo chuẩn TikTok ASR Anti-Spam Cadence
  thankFollow: (name: string, channel = 'Đua Ghe Việt Nam', lang: LiveLang = 'vi') =>
    lang === 'en'
      ? `Thank you ${name} for following ${channel}! Type a province name and tap hearts to race!`
      : `Cảm ơn ${name} đã theo dõi ${channel}! Gõ tên tỉnh rồi thả tim chèo phụ bà con nha!`,
  shareLines: [
    'Chia sẻ phiên live cho hội đồng hương vô chèo phụ, ghe đông là hóa Rồng Vàng liền bà con ơi!',
    'Đủ hai trăm tim cộng đồng là kích hoạt Đại Thủy Triều nhân đôi tốc độ toàn sông nha bà con!',
  ],
  shareLinesEn: [
    'Share the stream with friends so more rowers join your dragon boat and evolve into a Golden Dragon!',
    'Every two hundred community likes triggers a massive Tidal Surge doubling speed across the river!',
  ],

  loi: {
    chuyen: [
      (chang: string) => `Vòng đua mới tại ${chang}! Các đội ghe vào vạch xuất phát!`,
      (chang: string) => `Tiếng trống đã điểm trên ${chang}! Bà con ba mươi bốn tỉnh chuẩn bị mái dầm!`,
      (chang: string) => `Hạ thủy chặng ${chang}! Ba, hai, một, nổi trống chèo!`,
    ] as F1[],
    sanNha: [
      (tinh: string) => `Đây là khúc sông sân nhà của ${tinh}, đội ${tinh} được cộng mười phần trăm tốc độ!`,
      (tinh: string) => `Sân nhà của ${tinh}! Bà con ${tinh} đừng để đội khách qua mặt trên sông quê mình nha!`,
    ] as F1[],
    len: [
      (ten: string, tinh: string) => `${ten} đã xuống ghe ${tinh}!`,
      (ten: string, tinh: string) => `Đội ${tinh} đón thêm tay chèo ${ten}!`,
      (ten: string, tinh: string) => `${ten} gia nhập ghe ${tinh}, bấm thả tim liên tục để chèo nha!`,
    ] as F2[],
    doiGhe: [(ten: string, tinh: string) => `${ten} vừa chuyển sang đầu quân cho ghe ${tinh}!`] as F2[],
    bienDong: [(dao: string, tinh: string) => `Tự hào ${dao} thân yêu của Tổ quốc! Thêm một tay chèo tiếp lửa cho ghe ${tinh}!`] as F2[],
    tinhMoi: [
      (tinh: string) => `Ghe ${tinh} chính thức hạ thủy! Hội đồng hương ${tinh} đâu hết rồi, vô thả tim kéo ghe lên!`,
      (tinh: string) => `${tinh} đã nhập cuộc! Thêm một chiến thuyền lao vào đường đua!`,
    ] as F1[],
    lenCap: [
      (tinh: string, cap: string) => `Quá dữ! Ghe ${tinh} đông quân quá, tiến hóa thành ${cap}!`,
      (tinh: string, cap: string) => `Đội ${tinh} chính thức thăng cấp ${cap}, mái chèo mạnh hơn hẳn!`,
    ] as F2[],
    thuyTrieu: [
      'Đủ hai trăm tim cộng đồng! Đại thủy triều dâng cao, toàn bộ ghe trên sông được nhân đôi tốc độ suốt mười lăm giây!',
    ],
    chiaSeThuong: [
      'Cảm ơn bà con đã chia sẻ phiên live! Pháo hoa tiếp lửa đẩy toàn bộ đoàn ghe tiến thêm mười lăm mét!',
    ],
    caChep: [
      (tinh: string) => `Cá chép vàng vừa trồi lên cạnh ghe ${tinh}! Thả tim dồn dập mười giây để hóa rồng vượt vũ môn!`,
      (tinh: string) => `Cơ hội vàng cho ${tinh}! Cá chép tới rồi, bà con ${tinh} bấm tim lẹ tay lên!`,
    ] as F1[],
    vuMon: [
      (tinh: string) => `Cá chép hóa rồng! Ghe ${tinh} vượt vũ môn phóng thẳng lên trước!`,
      (tinh: string) => `Vượt vũ môn thành công! Chiến thuyền ${tinh} bay lên như vũ bão!`,
    ] as F1[],
    caChepTruot: [(tinh: string) => `Tiếc quá! Thiếu vài nhịp tim nữa thôi, cá chép cạnh ghe ${tinh} lặn mất rồi!`] as F1[],
    sucRong: [(tinh: string) => `Sức rồng nhập thể! Ghe ${tinh} tăng hai mươi phần trăm tốc độ suốt hai mươi giây!`] as F1[],
    songHep: [
      'Khúc sông hẹp! Hai bên bờ lấn sát vào rồi, ghe dẫn đầu coi chừng vướng nước xoáy!',
      'Vào eo sông hẹp! Ghe đầu bị ghìm tốc độ, thời cơ vàng cho đoàn sau bứt lên!',
    ],
    senNo: [
      'Mùa sen nở rộ! Các ghe ngoài tốp ba được nhân đôi sức chèo, thả tim bứt phá ngay bà con ơi!',
      'Hương sen tiếp sức! Mọi nhịp tim của đoàn bám đuổi lúc này đều tính gấp đôi mét!',
    ],
    vuot: [
      (tinh: string) => `Đổi ngôi đầu! Chiến thuyền ${tinh} vừa vượt mặt vươn lên hạng nhất!`,
      (tinh: string) => `Quá kịch tính! ${tinh} chèo cực sung, chiếm luôn ngôi đầu bảng rồi!`,
    ] as F1[],
    daiChien: [
      (a: string, b: string) => `Đại chiến rực lửa giữa ${a} và ${b}! Hai mũi ghe đang kè nhau từng mét nước!`,
      (a: string, b: string) => `${a} với ${b} đang so kè sát nút, bên nào mỏi tay trước là mất ngôi đầu!`,
    ] as F2[],
    nuocRut: [
      (dau: string, cach: string) => `Trống dồn nước rút! Ba mươi giây cuối cùng! ${dau} đang hơn ${cach} mét, dốc toàn lực thả tim nào!`,
      (dau: string, cach: string) => `Vào khúc nước rút quyết định! ${dau} dẫn trước ${cach} mét, các tỉnh phía sau vẫn kịp bứt lên!`,
    ] as F2[],
    tiepSuc: [(ten: string, tinh: string) => `Tay chèo ${ten} đang quạt mái dầm mạnh mẽ tiếp sức cho ${tinh}!`] as F2[],
    ketQua: [
      (tinh: string, met: string) => `Cán đích hạng nhất! Chúc mừng đội ghe ${tinh} chiến thắng oanh liệt với ${met} mét!`,
      (tinh: string, met: string) => `Quán quân vòng này gọi tên ${tinh} với thành tích ${met} mét! Quá xuất sắc!`,
    ] as F2[],
    lienTiep: (tinh: string, n: number) => `${tinh} đã vô địch ${n} vòng liên tiếp, giữ vững ngôi vương sông nước! Tỉnh nào đủ sức soán ngôi đây?`,
    khongAi: 'Vòng vừa rồi mặt sông còn vắng, bà con gõ tên tỉnh quê mình để hạ thủy đua vòng mới nha!',
    sacPhong: (ten: string, tinh: string, nhip: number, dh: string) =>
      `Chiếu sắc phong tay chèo xuất sắc nhất vòng gọi tên ${ten} của đội ${tinh}, đóng góp ${nhip} nhịp chèo, đạt danh hiệu ${dh}!`,
    chonSong: (a: string, b: string, c: string) => `Bình chọn khúc sông vòng tiếp theo! Bà con gõ ${a}, ${b}, hoặc ${c} vào khung bình luận nha!`,
    chotSong: (chang: string) => `Đã chốt! Vòng tiếp theo tranh tài trên ${chang}!`,
    binh: {
      dan: [
        (dau: string, cach: string) => `Đội ${dau} vẫn đang giữ nhịp đầu đoàn, bỏ cách phía sau ${cach} mét!`,
        (dau: string, cach: string) => `Mũi ghe ${dau} đang rẽ sóng dẫn trước ${cach} mét!`,
      ] as F2[],
      sat: [(a: string, b: string) => `${b} đang bám sát ngay sau lưng ${a}, khoảng cách chỉ còn tính bằng gang tấc!`] as F2[],
      moi: [
        (con: string) => `Trên bến vẫn còn ${con} tỉnh chưa hạ thủy. Quê bạn ở đâu? Gõ tên tỉnh một lần là có ghe đua ngay!`,
        () => 'Gõ tên tỉnh quê mình một lần để lên ghe, rồi bấm thả tim màn hình là ghe lao vút đi!',
        () => 'Gõ tên tỉnh cũ hay tên đảo như Phú Quốc, Côn Đảo, Hoàng Sa, Trường Sa đều vào đúng đội quê nhà nha!',
      ] as F1[],
      cuoi: [(tinh: string) => `Ghe ${tinh} đang tụt lại cuối đoàn rồi, đồng hương ${tinh} ơi thả tim giải cứu ghe quê mình lẹ lên!`] as F1[],
    },
    camQua: [
      (ten: string, tinh: string, giay: string) => `Cảm ơn ${ten} tiếp lửa! Ghe ${tinh} bật chế độ tên lửa bứt tốc suốt ${giay} giây!`,
      (ten: string, tinh: string, giay: string) => `Quá tuyệt vời ${ten} ơi! Chiến thuyền ${tinh} rẽ sóng lao vút thêm ${giay} giây!`,
    ] as F3[],
    camQuaChuaGhe: (ten: string, giay: string) =>
      `Cảm ơn ${ten} rất nhiều! Đã giữ sẵn ${giay} giây tăng tốc cho bạn, gõ ngay tên tỉnh quê mình để đẩy ghe nha!`,
    congBu: (ten: string, tinh: string, giay: string) =>
      `Kích hoạt tiếp sức bảo lưu của ${ten}! Ghe ${tinh} bứt tốc ngay ${giay} giây!`,
    nghiLive: (channel = 'Đua Ghe Việt Nam', topTinh: string) =>
      `Phiên live ${channel} xin phép thu quân tạm nghỉ tại đây! Cảm ơn bà con ba mươi bốn tỉnh thành đã chèo hết mình${topTinh ? `, đặc biệt chúc mừng đội dẫn đầu bảng vàng ${topTinh}` : ''}! Nhớ bấm Theo Dõi kênh và bật chuông thông báo để ca live sau vào giữ ngôi vương cho quê mình nha! Hẹn gặp lại bà con!`,
  },

  loiEn: {
    chuyen: [
      (chang: string) => `New dragon boat race at ${chang}! All teams take your starting lanes!`,
      (chang: string) => `Festival drums are sounding across ${chang}! Three, two, one, start rowing!`,
    ] as F1[],
    sanNha: [
      (tinh: string) => `This is the home river of ${tinh}, granting ${tinh} a ten percent speed bonus!`,
    ] as F1[],
    len: [
      (ten: string, tinh: string) => `${ten} just boarded the ${tinh} dragon boat!`,
      (ten: string, tinh: string) => `Team ${tinh} welcomes rower ${ten}! Tap hearts to paddle forward!`,
    ] as F2[],
    doiGhe: [(ten: string, tinh: string) => `${ten} switched over to team ${tinh}!`] as F2[],
    bienDong: [(dao: string, tinh: string) => `Proud salute from ${dao}! Another passionate rower joins ${tinh}!`] as F2[],
    tinhMoi: [
      (tinh: string) => `The ${tinh} dragon boat has launched! Supporters of ${tinh}, tap hearts to surge ahead!`,
    ] as F1[],
    lenCap: [
      (tinh: string, cap: string) => `Incredible crew size! ${tinh} just evolved into a ${cap}!`,
    ] as F2[],
    thuyTrieu: [
      'Two hundred community likes reached! Tidal Surge activated, doubling speed for every boat on the river for fifteen seconds!',
    ],
    chiaSeThuong: [
      'Thank you for sharing the stream! Fireworks boost pushes every racing boat forward by fifteen meters!',
    ],
    caChep: [
      (tinh: string) => `A Golden Carp appeared beside ${tinh}! Tap hearts fast within ten seconds for a massive Dragon Gate Leap!`,
    ] as F1[],
    vuMon: [
      (tinh: string) => `The Golden Carp transformed into a dragon! ${tinh} leaps straight ahead!`,
    ] as F1[],
    caChepTruot: [(tinh: string) => `So close! Just a few hearts short, the Golden Carp beside ${tinh} dived away!`] as F1[],
    sucRong: [(tinh: string) => `Dragon Might awakened! ${tinh} gains twenty percent extra speed for twenty seconds!`] as F1[],
    songHep: [
      'Narrow river gorge ahead! The leading boat hits swirling currents, giving the chasing pack a chance to catch up!',
    ],
    senNo: [
      'Lotus Bloom season! All boats outside the top three earn double meters on every heart tap!',
    ],
    vuot: [
      (tinh: string) => `New race leader! ${tinh} just surged ahead into first place!`,
    ] as F1[],
    daiChien: [
      (a: string, b: string) => `Fierce neck-and-neck showdown between ${a} and ${b}! Every tap counts!`,
    ] as F2[],
    nuocRut: [
      (dau: string, cach: string) => `Final thirty-second sprint! ${dau} leads by ${cach} meters, tap hearts at full power!`,
    ] as F2[],
    tiepSuc: [(ten: string, tinh: string) => `${ten} is paddling furiously to power up ${tinh}!`] as F2[],
    ketQua: [
      (tinh: string, met: string) => `First across the finish line! Congratulations to ${tinh} winning with ${met} meters!`,
    ] as F2[],
    lienTiep: (tinh: string, n: number) => `${tinh} has won ${n} rounds in a row! Who can dethrone the river champion?`,
    khongAi: 'The river was quiet that round. Type any Vietnam province name in chat to launch your dragon boat!',
    sacPhong: (ten: string, tinh: string, nhip: number, dh: string) =>
      `Round MVP honor goes to ${ten} of team ${tinh} with ${nhip} paddle strokes, earning the title ${dh}!`,
    chonSong: (a: string, b: string, c: string) => `Vote for the next river stage! Type ${a}, ${b}, or ${c} in the chat now!`,
    chotSong: (chang: string) => `Votes are locked! Next race heads to ${chang}!`,
    binh: {
      dan: [(dau: string, cach: string) => `Team ${dau} holds the lead, ${cach} meters ahead of the pack!`] as F2[],
      sat: [(a: string, b: string) => `${b} is closing in right behind ${a}, separated by just a few meters!`] as F2[],
      moi: [
        (con: string) => `${con} provinces are still waiting at the dock. Type a province name once in chat to launch your boat!`,
        () => 'Type a Vietnam province name to join a crew, then tap screen hearts to row!',
      ] as F1[],
      cuoi: [(tinh: string) => `Boat ${tinh} is trailing at the back — tap hearts to rescue your crew!`] as F1[],
    },
    camQua: [
      (ten: string, tinh: string, giay: string) => `Thank you ${ten} for the boost! ${tinh} ignites rocket speed for ${giay} seconds!`,
    ] as F3[],
    camQuaChuaGhe: (ten: string, giay: string) =>
      `Thank you so much ${ten}! We saved ${giay} seconds of rocket boost for you — type a province name now to launch!`,
    congBu: (ten: string, tinh: string, giay: string) =>
      `Activating saved boost from ${ten}! ${tinh} surges ahead for ${giay} seconds!`,
    nghiLive: (channel = 'Vietnam Dragon Boat Live', topTinh: string) =>
      `${channel} is wrapping up today's broadcast! Huge thanks to every rower${topTinh ? `, and congratulations to leaderboard champion ${topTinh}` : ''}! Remember to hit Follow and turn on notifications for our next race. See you soon!`,
  },
};

export const capCua = (soNguoi: number) => {
  let cap = 0;
  GAME.capNguoi.forEach((n, i) => soNguoi >= n && (cap = i));
  return cap;
};

export const tenCapTheoNgonNgu = (cap: number, lang: LiveLang = 'vi') =>
  (lang === 'en' ? GAME.tenCapEn[cap] : GAME.tenCap[cap]) ?? GAME.tenCap[0];

export const giayTangToc = (xu: number) => {
  let s = 0;
  for (const [x, g] of GAME.tangTocGiay) if (xu >= x) s = g;
  return s;
};

export const danhHieu = (nhip: number, lang: LiveLang = 'vi') => {
  const table = lang === 'en' ? GAME.danhHieuEn : GAME.danhHieu;
  let d = table[0][1];
  for (const [n, t] of table) if (nhip >= n) d = t;
  return d;
};

export const capBacTronDoi = (tongNhip: number, lang: LiveLang = 'vi') => {
  const table = lang === 'en' ? GAME.capTronDoiEn : GAME.capTronDoi;
  let d = table[0][1];
  for (const [n, t] of table) if (tongNhip >= n) d = t;
  return d;
};
