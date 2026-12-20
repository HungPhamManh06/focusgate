export const RANDOM_RESTART_CATEGORIES = [
  "environment",
  "energy",
  "brain",
  "action",
  "mind",
] as const;

export type RandomRestartCategory = (typeof RANDOM_RESTART_CATEGORIES)[number];

export type RandomRestartDifficulty = "light" | "focus";

export type MoodRecoveryLinkedFeature =
  | "breath"
  | "vibe"
  | "two_minute"
  | "mini_win"
  | "clutch_buff";

export interface RandomRestartChallenge {
  id: string;
  category: RandomRestartCategory;
  title: string;
  titleVi: string;
  description: string;
  descriptionVi: string;
  instructions: readonly string[];
  instructionsVi: readonly string[];
  /** Target duration in seconds. Most challenges are about three minutes. */
  durationSeconds: number;
  /** XP preview only in Phase 1. The server has not awarded this amount yet. */
  rewardXp: number;
  difficulty: RandomRestartDifficulty;
  /** Optional link to an existing Mood Boost feature so the UI can reuse it. */
  linkedFeature?: MoodRecoveryLinkedFeature;
  /** Set to false to remove a challenge from the pool without deleting it. */
  enabled?: boolean;
}

export const CATEGORY_LABELS: Record<
  RandomRestartCategory,
  { en: string; vi: string; shortEn: string; shortVi: string }
> = {
  environment: {
    en: "Environment",
    vi: "Môi trường",
    shortEn: "Change your surroundings",
    shortVi: "Thay đổi không gian",
  },
  energy: {
    en: "Energy",
    vi: "Năng lượng",
    shortEn: "Wake up your body",
    shortVi: "Đánh thức cơ thể",
  },
  brain: {
    en: "Brain",
    vi: "Tư duy",
    shortEn: "Activate your thinking",
    shortVi: "Kích hoạt tư duy",
  },
  action: {
    en: "Action",
    vi: "Hành động",
    shortEn: "Start moving forward",
    shortVi: "Bắt đầu tiến lên",
  },
  mind: {
    en: "Mind",
    vi: "Tâm trí",
    shortEn: "Lower the noise",
    shortVi: "Giảm xao nhãng",
  },
};

export const RANDOM_RESTART_CHALLENGES: readonly RandomRestartChallenge[] = [
  // ENVIRONMENT (10)
  {
    id: "desk-reset",
    category: "environment",
    title: "Desk Reset",
    titleVi: "Dọn lại bàn làm việc",
    description: "Clear five items from your desk so your next task has room to breathe.",
    descriptionVi: "Dọn năm món đồ trên bàn để nhiệm vụ tiếp theo có không gian thoáng hơn.",
    instructions: [
      "Pick up five items that do not belong on your desk right now.",
      "Put each item back in its place or in a small tidy pile.",
      "Wipe one clear spot where you will work next.",
    ],
    instructionsVi: [
      "Chọn năm món đồ không cần thiết trên bàn lúc này.",
      "Cất từng món về đúng chỗ hoặc gọn thành một chồng nhỏ.",
      "Lau một khoảng trống nơi bạn sẽ làm việc tiếp theo.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "change-your-world",
    category: "environment",
    title: "Change Your World",
    titleVi: "Đổi chỗ ngồi",
    description: "A new seat can give your attention a fresh start.",
    descriptionVi: "Một vị trí ngồi mới có thể giúp sự chú ý của bạn khởi động lại.",
    instructions: [
      "Stand up and move to a different seat or a different corner.",
      "Place your current task in front of you.",
      "Take three slow breaths before you continue.",
    ],
    instructionsVi: [
      "Đứng dậy và đổi sang ghế khác hoặc góc khác.",
      "Đặt nhiệm vụ hiện tại ngay trước mặt.",
      "Hít thở chậm ba nhịp trước khi tiếp tục.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "room-vibe-reset",
    category: "environment",
    title: "Room Vibe Reset",
    titleVi: "Đổi vibe phòng 3D",
    description: "Pick one 3D room vibe and let its soundtrack change the feel of your workspace.",
    descriptionVi: "Chọn một vibe phòng 3D và để nhạc nền đổi lại cảm giác không gian làm việc.",
    instructions: [
      "Open the room vibe selector below.",
      "Pick one vibe and let its soundtrack play for a moment.",
      "Close extra tabs and return to your desk.",
    ],
    instructionsVi: [
      "Mở phần chọn vibe phòng 3D bên dưới.",
      "Chọn một vibe và để nhạc nền phát một lát.",
      "Đóng bớt tab thừa rồi quay lại bàn làm việc.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
    linkedFeature: "vibe",
  },
  {
    id: "digital-cleanup",
    category: "environment",
    title: "Digital Cleanup",
    titleVi: "Dọn tab kỹ thuật số",
    description: "Close the tabs that pull your attention away from the work that matters.",
    descriptionVi: "Đóng những tab đang kéo sự chú ý khỏi công việc quan trọng.",
    instructions: [
      "Look at every open tab and keep only what your current task needs.",
      "Close unrelated tabs and mute noisy notifications.",
      "Return to your main work tab.",
    ],
    instructionsVi: [
      "Xem từng tab đang mở và giữ lại tab thật sự cần cho việc hiện tại.",
      "Đóng các tab không liên quan và tắt thông báo gây ồn.",
      "Quay lại tab làm việc chính.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "workspace-refresh",
    category: "environment",
    title: "Workspace Refresh",
    titleVi: "Làm mới không gian làm việc",
    description: "Reset your workspace so it invites focus instead of distraction.",
    descriptionVi: "Sắp xếp lại không gian làm việc để mời gọi sự tập trung thay vì xao nhãng.",
    instructions: [
      "Keep only the tools needed for the next task on your desk.",
      "Move your phone out of reach or face down.",
      "Arrange your notes, drink, and keyboard in a comfortable order.",
    ],
    instructionsVi: [
      "Chỉ giữ lại dụng cụ cần cho nhiệm vụ tiếp theo trên bàn.",
      "Đặt điện thoại xa tầm tay hoặc úp mặt xuống.",
      "Sắp xếp ghi chú, nước uống và bàn phím theo thứ tự dễ dùng.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "light-shift",
    category: "environment",
    title: "Light Shift",
    titleVi: "Điều chỉnh ánh sáng",
    description: "Change the light around you to signal that work time has started.",
    descriptionVi: "Thay đổi ánh sáng quanh bạn để báo hiệu giờ làm việc đã bắt đầu.",
    instructions: [
      "Open the curtain, switch on a lamp, or soften harsh glare.",
      "Make sure you can read your screen without squinting.",
      "Sit back and notice the new feel of the space.",
    ],
    instructionsVi: [
      "Mở rèm, bật đèn hoặc giảm ánh sáng chói.",
      "Đảm bảo bạn đọc được màn hình mà không phải nheo mắt.",
      "Ngồi lại và cảm nhận không gian mới.",
    ],
    durationSeconds: 90,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "air-reset",
    category: "environment",
    title: "Air Reset",
    titleVi: "Đổi không khí",
    description: "Let fresh air in and give your workspace a quick refresh.",
    descriptionVi: "Mở cửa cho không khí mới vào và làm mới không gian làm việc.",
    instructions: [
      "Open a window or step near a door for fresh air.",
      "Take five slow breaths while you wait.",
      "Return to your desk ready for the next step.",
    ],
    instructionsVi: [
      "Mở cửa sổ hoặc đứng gần cửa để hít không khí mới.",
      "Hít thở chậm năm nhịp trong lúc chờ.",
      "Quay lại bàn với tinh thần sẵn sàng cho bước tiếp theo.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "cable-calm",
    category: "environment",
    title: "Cable Calm",
    titleVi: "Gọn dây và phụ kiện",
    description: "Tidy the small clutter that makes your desk feel busy.",
    descriptionVi: "Dọn những chi tiết nhỏ khiến bàn làm việc trông bận rộn.",
    instructions: [
      "Gather loose cables, chargers, and small accessories.",
      "Arrange them neatly or put what you do not need in a drawer.",
      "Check that your working area feels open.",
    ],
    instructionsVi: [
      "Gom dây, củ sạc và phụ kiện nhỏ đang rời rạc.",
      "Sắp chúng gọn gàng hoặc cất phần không cần vào ngăn kéo.",
      "Kiểm tra để khu vực làm việc thật thoáng.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "clear-the-desk",
    category: "environment",
    title: "Clear the Desk",
    titleVi: "Giải phóng mặt bàn",
    description: "Start with a clean surface and let your mind follow.",
    descriptionVi: "Bắt đầu với mặt bàn sạch và để tâm trí theo đó.",
    instructions: [
      "Remove cups, wrappers, or anything that is only clutter.",
      "Stack papers or notebooks into one neat pile.",
      "Sit down and place your next task in the center.",
    ],
    instructionsVi: [
      "Dọn ly, vỏ bánh hoặc bất cứ thứ gì chỉ gây rối mắt.",
      "Xếp giấy tờ hoặc sổ tay thành một chồng gọn.",
      "Ngồi xuống và đặt nhiệm vụ tiếp theo ở chính giữa.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "view-reset",
    category: "environment",
    title: "View Reset",
    titleVi: "Đổi góc nhìn",
    description: "Change what you see on screen and around it to reduce visual noise.",
    descriptionVi: "Thay đổi những gì trên màn hình và quanh nó để giảm nhiễu thị giác.",
    instructions: [
      "Clear your desktop of files and windows you do not need now.",
      "Close extra apps or full-screen windows.",
      "Keep only the one window your task needs in view.",
    ],
    instructionsVi: [
      "Dọn các tệp và cửa sổ không cần trên màn hình lúc này.",
      "Đóng bớt ứng dụng hoặc cửa sổ toàn màn hình.",
      "Chỉ giữ cửa sổ thật sự cần cho nhiệm vụ trước mắt.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "paper-purge",
    category: "environment",
    title: "Paper Purge",
    titleVi: "Lọc bớt giấy tờ",
    description: "Remove five pieces of paper or notes you no longer need.",
    descriptionVi: "Loại bỏ năm tờ giấy hoặc ghi chú không còn cần nữa.",
    instructions: [
      "Find five old notes, receipts, or printouts.",
      "Recycle what is done and file what still matters.",
      "Leave only today's useful notes in sight.",
    ],
    instructionsVi: [
      "Tìm năm ghi chú, hóa đơn hoặc bản in cũ.",
      "Bỏ đi phần đã xong và cất phần còn quan trọng.",
      "Chỉ để lại trước mắt những ghi chú hữu ích hôm nay.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },

  // ENERGY (5)
  {
    id: "energy-boost",
    category: "energy",
    title: "Energy Boost",
    titleVi: "Nạp lại năng lượng",
    description: "Take a short, easy walk to wake up your body and your attention.",
    descriptionVi: "Đi bộ nhẹ một lát để đánh thức cơ thể và sự chú ý.",
    instructions: [
      "Stand up and walk around your room or hallway.",
      "Keep the pace easy and breathe naturally.",
      "Stop after a few minutes and return to your desk.",
    ],
    instructionsVi: [
      "Đứng dậy và đi lại quanh phòng hoặc hành lang.",
      "Giữ nhịp nhẹ nhàng và thở tự nhiên.",
      "Dừng lại sau vài phút rồi quay về bàn.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "water-break",
    category: "energy",
    title: "Water Break",
    titleVi: "Uống nước",
    description: "Rehydrate and give yourself a calm pause.",
    descriptionVi: "Bổ sung nước và cho bản thân một khoảng lặng nhẹ.",
    instructions: [
      "Get a glass of water.",
      "Drink it slowly without checking your phone.",
      "Take one slow breath before you return.",
    ],
    instructionsVi: [
      "Lấy một ly nước.",
      "Uống chậm rãi mà không xem điện thoại.",
      "Hít thở chậm một nhịp trước khi quay lại.",
    ],
    durationSeconds: 90,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "body-reset",
    category: "energy",
    title: "Body Reset",
    titleVi: "Thả lỏng cơ thể",
    description: "Release tension with a gentle stretch.",
    descriptionVi: "Giảm căng thẳng bằng vài động tác giãn nhẹ.",
    instructions: [
      "Roll your shoulders back five times.",
      "Stretch your arms overhead and gently turn your neck.",
      "Stand tall and drop your shoulders before sitting down.",
    ],
    instructionsVi: [
      "Xoay vai ra sau năm lần.",
      "Giơ tay lên cao và xoay cổ nhẹ nhàng.",
      "Đứng thẳng, thả lỏng vai rồi ngồi xuống.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },
  {
    id: "fresh-start",
    category: "energy",
    title: "Fresh Start",
    titleVi: "Rửa mặt tỉnh táo",
    description: "Cool water and a clean face can reset your mood.",
    descriptionVi: "Nước mát và gương mặt sạch giúp đổi mới tâm trạng.",
    instructions: [
      "Splash cool water on your face or rinse your hands and wrists.",
      "Dry off and look out the window for a moment.",
      "Return to your desk with one clear next step in mind.",
    ],
    instructionsVi: [
      "Rửa mặt bằng nước mát hoặc rửa tay và cổ tay.",
      "Lau khô và nhìn ra cửa sổ một lát.",
      "Quay lại bàn với một bước tiếp theo thật rõ trong đầu.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "stretch-escape",
    category: "energy",
    title: "Stretch Escape",
    titleVi: "Vươn vai đổi gió",
    description: "Stand up and loosen the spots that feel stiff.",
    descriptionVi: "Đứng dậy và làm mềm những vùng cơ đang cứng.",
    instructions: [
      "Stand and stretch your back and legs gently.",
      "Reach toward the ceiling three times.",
      "Sit down only when you feel a little looser.",
    ],
    instructionsVi: [
      "Đứng dậy và giãn lưng, chân thật nhẹ nhàng.",
      "Vươn tay lên trần ba lần.",
      "Chỉ ngồi xuống khi cảm thấy cơ thể thoải mái hơn.",
    ],
    durationSeconds: 120,
    rewardXp: 8,
    difficulty: "light",
  },

  // BRAIN (5)
  {
    id: "memory-challenge",
    category: "brain",
    title: "Memory Challenge",
    titleVi: "Thử thách trí nhớ",
    description: "Recall three things you learned recently without looking at your notes.",
    descriptionVi: "Nhớ lại ba điều bạn vừa học mà không xem ghi chú.",
    instructions: [
      "Close your notes and look away from the screen.",
      "Say or write three things you remember from your current topic.",
      "Open your notes only to check what you missed.",
    ],
    instructionsVi: [
      "Đóng ghi chú và nhìn ra khỏi màn hình.",
      "Nói hoặc viết ba điều bạn nhớ về nội dung đang học.",
      "Chỉ mở ghi chú để kiểm tra phần còn thiếu.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "focus",
  },
  {
    id: "explain-it",
    category: "brain",
    title: "Explain It",
    titleVi: "Giải thích thật đơn giản",
    description: "Explain what you are working on in three clear sentences.",
    descriptionVi: "Giải thích điều bạn đang làm bằng ba câu thật rõ.",
    instructions: [
      "Pretend you are explaining the topic to a friend.",
      "Write or say three sentences: what it is, why it matters, and one example.",
      "Keep the sentences simple and honest.",
    ],
    instructionsVi: [
      "Tưởng tượng bạn đang giải thích cho một người bạn.",
      "Viết hoặc nói ba câu: đó là gì, vì sao quan trọng và một ví dụ.",
      "Giữ câu ngắn gọn và thành thật.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "focus",
  },
  {
    id: "quick-recall",
    category: "brain",
    title: "Quick Recall",
    titleVi: "Ghi nhớ nhanh",
    description: "Write down what you remember before you continue.",
    descriptionVi: "Viết ra những gì còn nhớ trước khi tiếp tục.",
    instructions: [
      "Take a blank note or open a fresh document.",
      "Write for two minutes without editing yourself.",
      "Circle the most useful idea to carry forward.",
    ],
    instructionsVi: [
      "Lấy một tờ giấy trắng hoặc mở tài liệu mới.",
      "Viết trong hai phút mà không tự sửa.",
      "Khoanh ý hữu ích nhất để mang theo.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "focus",
  },
  {
    id: "mystery-question",
    category: "brain",
    title: "Mystery Question",
    titleVi: "Đặt câu hỏi lạ",
    description: "Create one question about your topic that you cannot answer yet.",
    descriptionVi: "Tạo một câu hỏi về nội dung đang học mà bạn chưa trả lời được.",
    instructions: [
      "Think about the part of your work that feels unclear.",
      "Write one specific question that starts with what, how, or why.",
      "Keep it nearby and return to your task with that question in mind.",
    ],
    instructionsVi: [
      "Nghĩ về phần công việc khiến bạn thấy chưa rõ.",
      "Viết một câu hỏi cụ thể bắt đầu bằng gì, thế nào hoặc vì sao.",
      "Để câu hỏi bên cạnh và quay lại việc với câu hỏi đó trong đầu.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "focus",
  },
  {
    id: "one-sentence-summary",
    category: "brain",
    title: "One-Sentence Summary",
    titleVi: "Tóm tắt một câu",
    description: "Compress your current work into one clear sentence.",
    descriptionVi: "Gói gọn công việc hiện tại vào một câu thật rõ.",
    instructions: [
      "Read your task title or the last note you wrote.",
      "Write a single sentence that says what needs to happen next.",
      "Use that sentence to restart the work.",
    ],
    instructionsVi: [
      "Đọc lại tên nhiệm vụ hoặc ghi chú gần nhất.",
      "Viết một câu duy nhất nói rõ việc cần làm tiếp theo.",
      "Dùng câu đó để bắt đầu làm việc lại.",
    ],
    durationSeconds: 150,
    rewardXp: 10,
    difficulty: "focus",
  },

  // ACTION (5)
  {
    id: "speed-run",
    category: "action",
    title: "Speed Run",
    titleVi: "Làm nhanh một phần nhỏ",
    description: "Finish one tiny piece of your task in the next few minutes.",
    descriptionVi: "Hoàn thành một phần rất nhỏ của nhiệm vụ trong vài phút tới.",
    instructions: [
      "Choose the smallest useful piece of your task.",
      "Work on only that piece for the challenge time.",
      "Stop when the time is up and note what comes next.",
    ],
    instructionsVi: [
      "Chọn phần nhỏ nhất nhưng hữu ích của nhiệm vụ.",
      "Chỉ làm phần đó trong thời gian thử thách.",
      "Hết giờ thì dừng lại và ghi bước tiếp theo.",
    ],
    durationSeconds: 180,
    rewardXp: 12,
    difficulty: "focus",
    linkedFeature: "two_minute",
  },
  {
    id: "first-strike",
    category: "action",
    title: "First Strike",
    titleVi: "Đánh nhát đầu tiên",
    description: "Take the first concrete action on the task you have been avoiding.",
    descriptionVi: "Thực hiện hành động cụ thể đầu tiên cho việc bạn đang né tránh.",
    instructions: [
      "Open the file, page, or tool your task needs.",
      "Do the first physical or digital step right now.",
      "Leave the task open when you finish.",
    ],
    instructionsVi: [
      "Mở tệp, trang hoặc công cụ cần cho nhiệm vụ.",
      "Làm bước đầu tiên ngay bây giờ, dù rất nhỏ.",
      "Để nhiệm vụ vẫn mở khi bạn hoàn thành thử thách.",
    ],
    durationSeconds: 120,
    rewardXp: 10,
    difficulty: "focus",
  },
  {
    id: "quick-win",
    category: "action",
    title: "Quick Win",
    titleVi: "Chiến thắng nhanh",
    description: "Complete one small job that has been sitting on your list.",
    descriptionVi: "Hoàn thành một việc nhỏ đang nằm chờ trong danh sách.",
    instructions: [
      "Pick a small task that can be finished in a few minutes.",
      "Do it now without switching to anything else.",
      "Tick it off or write down that it is done.",
    ],
    instructionsVi: [
      "Chọn một việc nhỏ có thể xong trong vài phút.",
      "Làm ngay mà không chuyển sang việc khác.",
      "Đánh dấu hoàn thành hoặc ghi lại rằng đã xong.",
    ],
    durationSeconds: 180,
    rewardXp: 12,
    difficulty: "focus",
    linkedFeature: "mini_win",
  },
  {
    id: "no-excuses",
    category: "action",
    title: "No Excuses",
    titleVi: "Không viện cớ",
    description: "Work on your task for three quiet minutes, starting now.",
    descriptionVi: "Làm việc trong ba phút yên lặng, bắt đầu ngay bây giờ.",
    instructions: [
      "Set your task in front of you and close everything else.",
      "Work for three minutes without checking messages.",
      "When the timer ends, decide your next step.",
    ],
    instructionsVi: [
      "Đặt nhiệm vụ trước mặt và đóng mọi thứ khác.",
      "Làm trong ba phút mà không kiểm tra tin nhắn.",
      "Khi hết giờ, quyết định bước tiếp theo.",
    ],
    durationSeconds: 180,
    rewardXp: 12,
    difficulty: "focus",
  },
  {
    id: "next-small-step",
    category: "action",
    title: "Next Small Step",
    titleVi: "Bước nhỏ tiếp theo",
    description: "Turn your task into one action so small that starting feels easy.",
    descriptionVi: "Chia nhiệm vụ thành một hành động nhỏ đến mức bắt đầu thật dễ.",
    instructions: [
      "Look at your current task and ask what the very next step is.",
      "Write the step as a verb, such as open, draft, or call.",
      "Do that step once before you return.",
    ],
    instructionsVi: [
      "Xem nhiệm vụ hiện tại và hỏi bước kế tiếp thật sự là gì.",
      "Viết bước đó thành một động từ như mở, soạn hoặc gọi.",
      "Làm bước đó một lần trước khi quay lại.",
    ],
    durationSeconds: 120,
    rewardXp: 10,
    difficulty: "light",
  },

  // MIND (5)
  {
    id: "silence-mode",
    category: "mind",
    title: "Silence Mode",
    titleVi: "Chế độ yên lặng",
    description: "Spend a few minutes without sound, notifications, or scrolling.",
    descriptionVi: "Dành vài phút không âm thanh, không thông báo, không lướt mạng.",
    instructions: [
      "Mute notifications and put your phone away.",
      "Sit quietly and let the room be still.",
      "Return to your task when the timer ends.",
    ],
    instructionsVi: [
      "Tắt thông báo và cất điện thoại đi.",
      "Ngồi yên và để căn phòng lặng lại.",
      "Quay lại nhiệm vụ khi hết giờ.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "deep-breathing",
    category: "mind",
    title: "Deep Breathing",
    titleVi: "Hít thở sâu",
    description: "Slow your breathing to settle your body before you continue.",
    descriptionVi: "Làm chậm hơi thở để cơ thể lắng lại trước khi tiếp tục.",
    instructions: [
      "Sit comfortably with your feet on the floor.",
      "Breathe in for four counts and out for six counts, five times.",
      "Open your eyes and choose your next action.",
    ],
    instructionsVi: [
      "Ngồi thoải mái, đặt chân trên sàn.",
      "Hít vào bốn nhịp, thở ra sáu nhịp, lặp lại năm lần.",
      "Mở mắt và chọn hành động tiếp theo.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
    linkedFeature: "breath",
  },
  {
    id: "clear-your-mind",
    category: "mind",
    title: "Clear Your Mind",
    titleVi: "Xả đầu óc",
    description: "Empty the thoughts that keep pulling you away from your task.",
    descriptionVi: "Xả những suy nghĩ đang kéo bạn khỏi nhiệm vụ.",
    instructions: [
      "Write every distracting thought on a piece of paper.",
      "Put the paper aside; you can return to those thoughts later.",
      "Pick one thing from your task and begin again.",
    ],
    instructionsVi: [
      "Viết mọi suy nghĩ gây xao nhãng ra giấy.",
      "Đặt tờ giấy sang bên; bạn có thể xem lại sau.",
      "Chọn một việc trong nhiệm vụ và bắt đầu lại.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "digital-detox",
    category: "mind",
    title: "Digital Detox",
    titleVi: "Tách khỏi màn hình",
    description: "Step away from every screen for a short pause.",
    descriptionVi: "Rời xa mọi màn hình trong một khoảng nghỉ ngắn.",
    instructions: [
      "Turn off or move away from all screens.",
      "Look at something far away or rest your eyes.",
      "Come back only when you are ready to work.",
    ],
    instructionsVi: [
      "Tắt hoặc rời xa mọi màn hình.",
      "Nhìn một vật ở xa hoặc để mắt nghỉ ngơi.",
      "Chỉ quay lại khi bạn sẵn sàng làm việc.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
  {
    id: "single-tasking-pause",
    category: "mind",
    title: "Single-Tasking Pause",
    titleVi: "Dừng đa nhiệm",
    description: "Choose one thing to focus on and let the rest wait.",
    descriptionVi: "Chọn một việc để tập trung và để phần còn lại chờ.",
    instructions: [
      "Name the one task that matters most right now.",
      "Say out loud what you will ignore for the next few minutes.",
      "Close the extra windows and return to that one task.",
    ],
    instructionsVi: [
      "Gọi tên một việc quan trọng nhất lúc này.",
      "Nói to điều bạn sẽ bỏ qua trong vài phút tới.",
      "Đóng các cửa sổ thừa và quay lại việc đó.",
    ],
    durationSeconds: 180,
    rewardXp: 10,
    difficulty: "light",
  },
];
