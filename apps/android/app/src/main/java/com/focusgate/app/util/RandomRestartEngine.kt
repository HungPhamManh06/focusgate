package com.focusgate.app.util

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class RandomRestartCategory(
    val key: String,
    val labelEn: String,
    val labelVi: String,
    val shortEn: String,
    val shortVi: String,
) {
    ENVIRONMENT("environment", "Environment", "Môi trường", "Change your surroundings", "Thay đổi không gian"),
    ENERGY("energy", "Energy", "Năng lượng", "Wake up your body", "Đánh thức cơ thể"),
    BRAIN("brain", "Brain", "Tư duy", "Activate your thinking", "Kích hoạt tư duy"),
    ACTION("action", "Action", "Hành động", "Start moving forward", "Bắt đầu tiến lên"),
    MIND("mind", "Mind", "Tâm trí", "Lower the noise", "Giảm xao nhãng"),
}

enum class MoodRecoveryLinkedFeature(val key: String) {
    BREATH("breath"),
    VIBE("vibe"),
    TWO_MINUTE("two_minute"),
    MINI_WIN("mini_win"),
    CLUTCH_BUFF("clutch_buff"),
}

data class RandomRestartChallenge(
    val id: String,
    val category: RandomRestartCategory,
    val title: String,
    val titleVi: String,
    val description: String,
    val descriptionVi: String,
    val instructions: List<String>,
    val instructionsVi: List<String>,
    val durationSeconds: Int,
    val rewardXp: Int,
    val difficulty: String,
    val linkedFeature: MoodRecoveryLinkedFeature? = null,
    val enabled: Boolean = true,
)

enum class RandomRestartStage(val key: String) {
    IDLE("idle"),
    CHALLENGE("challenge"),
    COMPLETE("complete"),
}

data class RandomRestartSession(
    val version: Int = 1,
    val dateKey: String,
    val stage: RandomRestartStage = RandomRestartStage.IDLE,
    val challengeId: String? = null,
    val challengeStartedAtMs: Long? = null,
    val recentIds: List<String> = emptyList(),
    val completedToday: Int = 0,
)

data class RestartContinuationTask(
    val id: String,
    val title: String,
    val status: String,
    val inTodayPlan: Boolean,
)

data class RollChallengeResult(
    val session: RandomRestartSession,
    val challenge: RandomRestartChallenge?,
)

/**
 * Native Android Random Restart / Mood Recovery rules, mirrored from the web engine.
 *
 * The challenge pool, weighted category pick, recent-history skip, date rollover,
 * stage transitions and storage validation match `apps/web/lib/domain/random-restart-engine.ts`.
 * XP shown by the UI is a preview only; no XP or coins are awarded here.
 */
object RandomRestartEngine {
    const val RECENT_LIMIT = 8
    const val STORAGE_PREFS = "focusgate_random_restart_v1"
    const val STORAGE_KEY = "session_v1"

    val CATEGORY_WEIGHTS: Map<RandomRestartCategory, Double> = mapOf(
        RandomRestartCategory.ENVIRONMENT to 0.25,
        RandomRestartCategory.ENERGY to 0.20,
        RandomRestartCategory.BRAIN to 0.20,
        RandomRestartCategory.ACTION to 0.25,
        RandomRestartCategory.MIND to 0.10,
    )

    val CHALLENGES: List<RandomRestartChallenge> = listOf(
        // ENVIRONMENT (10)
        RandomRestartChallenge(
            id = "desk-reset",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Desk Reset",
            titleVi = "Dọn lại bàn làm việc",
            description = "Clear five items from your desk so your next task has room to breathe.",
            descriptionVi = "Dọn năm món đồ trên bàn để nhiệm vụ tiếp theo có không gian thoáng hơn.",
            instructions = listOf(
                "Pick up five items that do not belong on your desk right now.",
                "Put each item back in its place or in a small tidy pile.",
                "Wipe one clear spot where you will work next.",
            ),
            instructionsVi = listOf(
                "Chọn năm món đồ không cần thiết trên bàn lúc này.",
                "Cất từng món về đúng chỗ hoặc gọn thành một chồng nhỏ.",
                "Lau một khoảng trống nơi bạn sẽ làm việc tiếp theo.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "change-your-world",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Change Your World",
            titleVi = "Đổi chỗ ngồi",
            description = "A new seat can give your attention a fresh start.",
            descriptionVi = "Một vị trí ngồi mới có thể giúp sự chú ý của bạn khởi động lại.",
            instructions = listOf(
                "Stand up and move to a different seat or a different corner.",
                "Place your current task in front of you.",
                "Take three slow breaths before you continue.",
            ),
            instructionsVi = listOf(
                "Đứng dậy và đổi sang ghế khác hoặc góc khác.",
                "Đặt nhiệm vụ hiện tại ngay trước mặt.",
                "Hít thở chậm ba nhịp trước khi tiếp tục.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "room-vibe-reset",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Room Vibe Reset",
            titleVi = "Đổi vibe phòng 3D",
            description = "Pick one 3D room vibe and let its soundtrack change the feel of your workspace.",
            descriptionVi = "Chọn một vibe phòng 3D và để nhạc nền đổi lại cảm giác không gian làm việc.",
            instructions = listOf(
                "Open the room vibe selector below.",
                "Pick one vibe and let its soundtrack play for a moment.",
                "Close extra tabs and return to your desk.",
            ),
            instructionsVi = listOf(
                "Mở phần chọn vibe phòng 3D bên dưới.",
                "Chọn một vibe và để nhạc nền phát một lát.",
                "Đóng bớt tab thừa rồi quay lại bàn làm việc.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
            linkedFeature = MoodRecoveryLinkedFeature.VIBE,
        ),
        RandomRestartChallenge(
            id = "digital-cleanup",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Digital Cleanup",
            titleVi = "Dọn tab kỹ thuật số",
            description = "Close the tabs that pull your attention away from the work that matters.",
            descriptionVi = "Đóng những tab đang kéo sự chú ý khỏi công việc quan trọng.",
            instructions = listOf(
                "Look at every open tab and keep only what your current task needs.",
                "Close unrelated tabs and mute noisy notifications.",
                "Return to your main work tab.",
            ),
            instructionsVi = listOf(
                "Xem từng tab đang mở và giữ lại tab thật sự cần cho việc hiện tại.",
                "Đóng các tab không liên quan và tắt thông báo gây ồn.",
                "Quay lại tab làm việc chính.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "workspace-refresh",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Workspace Refresh",
            titleVi = "Làm mới không gian làm việc",
            description = "Reset your workspace so it invites focus instead of distraction.",
            descriptionVi = "Sắp xếp lại không gian làm việc để mời gọi sự tập trung thay vì xao nhãng.",
            instructions = listOf(
                "Keep only the tools needed for the next task on your desk.",
                "Move your phone out of reach or face down.",
                "Arrange your notes, drink, and keyboard in a comfortable order.",
            ),
            instructionsVi = listOf(
                "Chỉ giữ lại dụng cụ cần cho nhiệm vụ tiếp theo trên bàn.",
                "Đặt điện thoại xa tầm tay hoặc úp mặt xuống.",
                "Sắp xếp ghi chú, nước uống và bàn phím theo thứ tự dễ dùng.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "light-shift",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Light Shift",
            titleVi = "Điều chỉnh ánh sáng",
            description = "Change the light around you to signal that work time has started.",
            descriptionVi = "Thay đổi ánh sáng quanh bạn để báo hiệu giờ làm việc đã bắt đầu.",
            instructions = listOf(
                "Open the curtain, switch on a lamp, or soften harsh glare.",
                "Make sure you can read your screen without squinting.",
                "Sit back and notice the new feel of the space.",
            ),
            instructionsVi = listOf(
                "Mở rèm, bật đèn hoặc giảm ánh sáng chói.",
                "Đảm bảo bạn đọc được màn hình mà không phải nheo mắt.",
                "Ngồi lại và cảm nhận không gian mới.",
            ),
            durationSeconds = 90,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "air-reset",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Air Reset",
            titleVi = "Đổi không khí",
            description = "Let fresh air in and give your workspace a quick refresh.",
            descriptionVi = "Mở cửa cho không khí mới vào và làm mới không gian làm việc.",
            instructions = listOf(
                "Open a window or step near a door for fresh air.",
                "Take five slow breaths while you wait.",
                "Return to your desk ready for the next step.",
            ),
            instructionsVi = listOf(
                "Mở cửa sổ hoặc đứng gần cửa để hít không khí mới.",
                "Hít thở chậm năm nhịp trong lúc chờ.",
                "Quay lại bàn với tinh thần sẵn sàng cho bước tiếp theo.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "cable-calm",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Cable Calm",
            titleVi = "Gọn dây và phụ kiện",
            description = "Tidy the small clutter that makes your desk feel busy.",
            descriptionVi = "Dọn những chi tiết nhỏ khiến bàn làm việc trông bận rộn.",
            instructions = listOf(
                "Gather loose cables, chargers, and small accessories.",
                "Arrange them neatly or put what you do not need in a drawer.",
                "Check that your working area feels open.",
            ),
            instructionsVi = listOf(
                "Gom dây, củ sạc và phụ kiện nhỏ đang rời rạc.",
                "Sắp chúng gọn gàng hoặc cất phần không cần vào ngăn kéo.",
                "Kiểm tra để khu vực làm việc thật thoáng.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "clear-the-desk",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Clear the Desk",
            titleVi = "Giải phóng mặt bàn",
            description = "Start with a clean surface and let your mind follow.",
            descriptionVi = "Bắt đầu với mặt bàn sạch và để tâm trí theo đó.",
            instructions = listOf(
                "Remove cups, wrappers, or anything that is only clutter.",
                "Stack papers or notebooks into one neat pile.",
                "Sit down and place your next task in the center.",
            ),
            instructionsVi = listOf(
                "Dọn ly, vỏ bánh hoặc bất cứ thứ gì chỉ gây rối mắt.",
                "Xếp giấy tờ hoặc sổ tay thành một chồng gọn.",
                "Ngồi xuống và đặt nhiệm vụ tiếp theo ở chính giữa.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "view-reset",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "View Reset",
            titleVi = "Đổi góc nhìn",
            description = "Change what you see on screen and around it to reduce visual noise.",
            descriptionVi = "Thay đổi những gì trên màn hình và quanh nó để giảm nhiễu thị giác.",
            instructions = listOf(
                "Clear your desktop of files and windows you do not need now.",
                "Close extra apps or full-screen windows.",
                "Keep only the one window your task needs in view.",
            ),
            instructionsVi = listOf(
                "Dọn các tệp và cửa sổ không cần trên màn hình lúc này.",
                "Đóng bớt ứng dụng hoặc cửa sổ toàn màn hình.",
                "Chỉ giữ cửa sổ thật sự cần cho nhiệm vụ trước mắt.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "paper-purge",
            category = RandomRestartCategory.ENVIRONMENT,
            title = "Paper Purge",
            titleVi = "Lọc bớt giấy tờ",
            description = "Remove five pieces of paper or notes you no longer need.",
            descriptionVi = "Loại bỏ năm tờ giấy hoặc ghi chú không còn cần nữa.",
            instructions = listOf(
                "Find five old notes, receipts, or printouts.",
                "Recycle what is done and file what still matters.",
                "Leave only today's useful notes in sight.",
            ),
            instructionsVi = listOf(
                "Tìm năm ghi chú, hóa đơn hoặc bản in cũ.",
                "Bỏ đi phần đã xong và cất phần còn quan trọng.",
                "Chỉ để lại trước mắt những ghi chú hữu ích hôm nay.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),

        // ENERGY (5)
        RandomRestartChallenge(
            id = "energy-boost",
            category = RandomRestartCategory.ENERGY,
            title = "Energy Boost",
            titleVi = "Nạp lại năng lượng",
            description = "Take a short, easy walk to wake up your body and your attention.",
            descriptionVi = "Đi bộ nhẹ một lát để đánh thức cơ thể và sự chú ý.",
            instructions = listOf(
                "Stand up and walk around your room or hallway.",
                "Keep the pace easy and breathe naturally.",
                "Stop after a few minutes and return to your desk.",
            ),
            instructionsVi = listOf(
                "Đứng dậy và đi lại quanh phòng hoặc hành lang.",
                "Giữ nhịp nhẹ nhàng và thở tự nhiên.",
                "Dừng lại sau vài phút rồi quay về bàn.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "water-break",
            category = RandomRestartCategory.ENERGY,
            title = "Water Break",
            titleVi = "Uống nước",
            description = "Rehydrate and give yourself a calm pause.",
            descriptionVi = "Bổ sung nước và cho bản thân một khoảng lặng nhẹ.",
            instructions = listOf(
                "Get a glass of water.",
                "Drink it slowly without checking your phone.",
                "Take one slow breath before you return.",
            ),
            instructionsVi = listOf(
                "Lấy một ly nước.",
                "Uống chậm rãi mà không xem điện thoại.",
                "Hít thở chậm một nhịp trước khi quay lại.",
            ),
            durationSeconds = 90,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "body-reset",
            category = RandomRestartCategory.ENERGY,
            title = "Body Reset",
            titleVi = "Thả lỏng cơ thể",
            description = "Release tension with a gentle stretch.",
            descriptionVi = "Giảm căng thẳng bằng vài động tác giãn nhẹ.",
            instructions = listOf(
                "Roll your shoulders back five times.",
                "Stretch your arms overhead and gently turn your neck.",
                "Stand tall and drop your shoulders before sitting down.",
            ),
            instructionsVi = listOf(
                "Xoay vai ra sau năm lần.",
                "Giơ tay lên cao và xoay cổ nhẹ nhàng.",
                "Đứng thẳng, thả lỏng vai rồi ngồi xuống.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "fresh-start",
            category = RandomRestartCategory.ENERGY,
            title = "Fresh Start",
            titleVi = "Rửa mặt tỉnh táo",
            description = "Cool water and a clean face can reset your mood.",
            descriptionVi = "Nước mát và gương mặt sạch giúp đổi mới tâm trạng.",
            instructions = listOf(
                "Splash cool water on your face or rinse your hands and wrists.",
                "Dry off and look out the window for a moment.",
                "Return to your desk with one clear next step in mind.",
            ),
            instructionsVi = listOf(
                "Rửa mặt bằng nước mát hoặc rửa tay và cổ tay.",
                "Lau khô và nhìn ra cửa sổ một lát.",
                "Quay lại bàn với một bước tiếp theo thật rõ trong đầu.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "stretch-escape",
            category = RandomRestartCategory.ENERGY,
            title = "Stretch Escape",
            titleVi = "Vươn vai đổi gió",
            description = "Stand up and loosen the spots that feel stiff.",
            descriptionVi = "Đứng dậy và làm mềm những vùng cơ đang cứng.",
            instructions = listOf(
                "Stand and stretch your back and legs gently.",
                "Reach toward the ceiling three times.",
                "Sit down only when you feel a little looser.",
            ),
            instructionsVi = listOf(
                "Đứng dậy và giãn lưng, chân thật nhẹ nhàng.",
                "Vươn tay lên trần ba lần.",
                "Chỉ ngồi xuống khi cảm thấy cơ thể thoải mái hơn.",
            ),
            durationSeconds = 120,
            rewardXp = 8,
            difficulty = "light",
        ),

        // BRAIN (5)
        RandomRestartChallenge(
            id = "memory-challenge",
            category = RandomRestartCategory.BRAIN,
            title = "Memory Challenge",
            titleVi = "Thử thách trí nhớ",
            description = "Recall three things you learned recently without looking at your notes.",
            descriptionVi = "Nhớ lại ba điều bạn vừa học mà không xem ghi chú.",
            instructions = listOf(
                "Close your notes and look away from the screen.",
                "Say or write three things you remember from your current topic.",
                "Open your notes only to check what you missed.",
            ),
            instructionsVi = listOf(
                "Đóng ghi chú và nhìn ra khỏi màn hình.",
                "Nói hoặc viết ba điều bạn nhớ về nội dung đang học.",
                "Chỉ mở ghi chú để kiểm tra phần còn thiếu.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "explain-it",
            category = RandomRestartCategory.BRAIN,
            title = "Explain It",
            titleVi = "Giải thích thật đơn giản",
            description = "Explain what you are working on in three clear sentences.",
            descriptionVi = "Giải thích điều bạn đang làm bằng ba câu thật rõ.",
            instructions = listOf(
                "Pretend you are explaining the topic to a friend.",
                "Write or say three sentences: what it is, why it matters, and one example.",
                "Keep the sentences simple and honest.",
            ),
            instructionsVi = listOf(
                "Tưởng tượng bạn đang giải thích cho một người bạn.",
                "Viết hoặc nói ba câu: đó là gì, vì sao quan trọng và một ví dụ.",
                "Giữ câu ngắn gọn và thành thật.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "quick-recall",
            category = RandomRestartCategory.BRAIN,
            title = "Quick Recall",
            titleVi = "Ghi nhớ nhanh",
            description = "Write down what you remember before you continue.",
            descriptionVi = "Viết ra những gì còn nhớ trước khi tiếp tục.",
            instructions = listOf(
                "Take a blank note or open a fresh document.",
                "Write for two minutes without editing yourself.",
                "Circle the most useful idea to carry forward.",
            ),
            instructionsVi = listOf(
                "Lấy một tờ giấy trắng hoặc mở tài liệu mới.",
                "Viết trong hai phút mà không tự sửa.",
                "Khoanh ý hữu ích nhất để mang theo.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "mystery-question",
            category = RandomRestartCategory.BRAIN,
            title = "Mystery Question",
            titleVi = "Đặt câu hỏi lạ",
            description = "Create one question about your topic that you cannot answer yet.",
            descriptionVi = "Tạo một câu hỏi về nội dung đang học mà bạn chưa trả lời được.",
            instructions = listOf(
                "Think about the part of your work that feels unclear.",
                "Write one specific question that starts with what, how, or why.",
                "Keep it nearby and return to your task with that question in mind.",
            ),
            instructionsVi = listOf(
                "Nghĩ về phần công việc khiến bạn thấy chưa rõ.",
                "Viết một câu hỏi cụ thể bắt đầu bằng gì, thế nào hoặc vì sao.",
                "Để câu hỏi bên cạnh và quay lại việc với câu hỏi đó trong đầu.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "one-sentence-summary",
            category = RandomRestartCategory.BRAIN,
            title = "One-Sentence Summary",
            titleVi = "Tóm tắt một câu",
            description = "Compress your current work into one clear sentence.",
            descriptionVi = "Gói gọn công việc hiện tại vào một câu thật rõ.",
            instructions = listOf(
                "Read your task title or the last note you wrote.",
                "Write a single sentence that says what needs to happen next.",
                "Use that sentence to restart the work.",
            ),
            instructionsVi = listOf(
                "Đọc lại tên nhiệm vụ hoặc ghi chú gần nhất.",
                "Viết một câu duy nhất nói rõ việc cần làm tiếp theo.",
                "Dùng câu đó để bắt đầu làm việc lại.",
            ),
            durationSeconds = 150,
            rewardXp = 10,
            difficulty = "focus",
        ),

        // ACTION (5)
        RandomRestartChallenge(
            id = "speed-run",
            category = RandomRestartCategory.ACTION,
            title = "Speed Run",
            titleVi = "Làm nhanh một phần nhỏ",
            description = "Finish one tiny piece of your task in the next few minutes.",
            descriptionVi = "Hoàn thành một phần rất nhỏ của nhiệm vụ trong vài phút tới.",
            instructions = listOf(
                "Choose the smallest useful piece of your task.",
                "Work on only that piece for the challenge time.",
                "Stop when the time is up and note what comes next.",
            ),
            instructionsVi = listOf(
                "Chọn phần nhỏ nhất nhưng hữu ích của nhiệm vụ.",
                "Chỉ làm phần đó trong thời gian thử thách.",
                "Hết giờ thì dừng lại và ghi bước tiếp theo.",
            ),
            durationSeconds = 180,
            rewardXp = 12,
            difficulty = "focus",
            linkedFeature = MoodRecoveryLinkedFeature.TWO_MINUTE,
        ),
        RandomRestartChallenge(
            id = "first-strike",
            category = RandomRestartCategory.ACTION,
            title = "First Strike",
            titleVi = "Đánh nhát đầu tiên",
            description = "Take the first concrete action on the task you have been avoiding.",
            descriptionVi = "Thực hiện hành động cụ thể đầu tiên cho việc bạn đang né tránh.",
            instructions = listOf(
                "Open the file, page, or tool your task needs.",
                "Do the first physical or digital step right now.",
                "Leave the task open when you finish.",
            ),
            instructionsVi = listOf(
                "Mở tệp, trang hoặc công cụ cần cho nhiệm vụ.",
                "Làm bước đầu tiên ngay bây giờ, dù rất nhỏ.",
                "Để nhiệm vụ vẫn mở khi bạn hoàn thành thử thách.",
            ),
            durationSeconds = 120,
            rewardXp = 10,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "quick-win",
            category = RandomRestartCategory.ACTION,
            title = "Quick Win",
            titleVi = "Chiến thắng nhanh",
            description = "Complete one small job that has been sitting on your list.",
            descriptionVi = "Hoàn thành một việc nhỏ đang nằm chờ trong danh sách.",
            instructions = listOf(
                "Pick a small task that can be finished in a few minutes.",
                "Do it now without switching to anything else.",
                "Tick it off or write down that it is done.",
            ),
            instructionsVi = listOf(
                "Chọn một việc nhỏ có thể xong trong vài phút.",
                "Làm ngay mà không chuyển sang việc khác.",
                "Đánh dấu hoàn thành hoặc ghi lại rằng đã xong.",
            ),
            durationSeconds = 180,
            rewardXp = 12,
            difficulty = "focus",
            linkedFeature = MoodRecoveryLinkedFeature.MINI_WIN,
        ),
        RandomRestartChallenge(
            id = "no-excuses",
            category = RandomRestartCategory.ACTION,
            title = "No Excuses",
            titleVi = "Không viện cớ",
            description = "Work on your task for three quiet minutes, starting now.",
            descriptionVi = "Làm việc trong ba phút yên lặng, bắt đầu ngay bây giờ.",
            instructions = listOf(
                "Set your task in front of you and close everything else.",
                "Work for three minutes without checking messages.",
                "When the timer ends, decide your next step.",
            ),
            instructionsVi = listOf(
                "Đặt nhiệm vụ trước mặt và đóng mọi thứ khác.",
                "Làm trong ba phút mà không kiểm tra tin nhắn.",
                "Khi hết giờ, quyết định bước tiếp theo.",
            ),
            durationSeconds = 180,
            rewardXp = 12,
            difficulty = "focus",
        ),
        RandomRestartChallenge(
            id = "next-small-step",
            category = RandomRestartCategory.ACTION,
            title = "Next Small Step",
            titleVi = "Bước nhỏ tiếp theo",
            description = "Turn your task into one action so small that starting feels easy.",
            descriptionVi = "Chia nhiệm vụ thành một hành động nhỏ đến mức bắt đầu thật dễ.",
            instructions = listOf(
                "Look at your current task and ask what the very next step is.",
                "Write the step as a verb, such as open, draft, or call.",
                "Do that step once before you return.",
            ),
            instructionsVi = listOf(
                "Xem nhiệm vụ hiện tại và hỏi bước kế tiếp thật sự là gì.",
                "Viết bước đó thành một động từ như mở, soạn hoặc gọi.",
                "Làm bước đó một lần trước khi quay lại.",
            ),
            durationSeconds = 120,
            rewardXp = 10,
            difficulty = "light",
        ),

        // MIND (5)
        RandomRestartChallenge(
            id = "silence-mode",
            category = RandomRestartCategory.MIND,
            title = "Silence Mode",
            titleVi = "Chế độ yên lặng",
            description = "Spend a few minutes without sound, notifications, or scrolling.",
            descriptionVi = "Dành vài phút không âm thanh, không thông báo, không lướt mạng.",
            instructions = listOf(
                "Mute notifications and put your phone away.",
                "Sit quietly and let the room be still.",
                "Return to your task when the timer ends.",
            ),
            instructionsVi = listOf(
                "Tắt thông báo và cất điện thoại đi.",
                "Ngồi yên và để căn phòng lặng lại.",
                "Quay lại nhiệm vụ khi hết giờ.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "deep-breathing",
            category = RandomRestartCategory.MIND,
            title = "Deep Breathing",
            titleVi = "Hít thở sâu",
            description = "Slow your breathing to settle your body before you continue.",
            descriptionVi = "Làm chậm hơi thở để cơ thể lắng lại trước khi tiếp tục.",
            instructions = listOf(
                "Sit comfortably with your feet on the floor.",
                "Breathe in for four counts and out for six counts, five times.",
                "Open your eyes and choose your next action.",
            ),
            instructionsVi = listOf(
                "Ngồi thoải mái, đặt chân trên sàn.",
                "Hít vào bốn nhịp, thở ra sáu nhịp, lặp lại năm lần.",
                "Mở mắt và chọn hành động tiếp theo.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
            linkedFeature = MoodRecoveryLinkedFeature.BREATH,
        ),
        RandomRestartChallenge(
            id = "clear-your-mind",
            category = RandomRestartCategory.MIND,
            title = "Clear Your Mind",
            titleVi = "Xả đầu óc",
            description = "Empty the thoughts that keep pulling you away from your task.",
            descriptionVi = "Xả những suy nghĩ đang kéo bạn khỏi nhiệm vụ.",
            instructions = listOf(
                "Write every distracting thought on a piece of paper.",
                "Put the paper aside; you can return to those thoughts later.",
                "Pick one thing from your task and begin again.",
            ),
            instructionsVi = listOf(
                "Viết mọi suy nghĩ gây xao nhãng ra giấy.",
                "Đặt tờ giấy sang bên; bạn có thể xem lại sau.",
                "Chọn một việc trong nhiệm vụ và bắt đầu lại.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "digital-detox",
            category = RandomRestartCategory.MIND,
            title = "Digital Detox",
            titleVi = "Tách khỏi màn hình",
            description = "Step away from every screen for a short pause.",
            descriptionVi = "Rời xa mọi màn hình trong một khoảng nghỉ ngắn.",
            instructions = listOf(
                "Turn off or move away from all screens.",
                "Look at something far away or rest your eyes.",
                "Come back only when you are ready to work.",
            ),
            instructionsVi = listOf(
                "Tắt hoặc rời xa mọi màn hình.",
                "Nhìn một vật ở xa hoặc để mắt nghỉ ngơi.",
                "Chỉ quay lại khi bạn sẵn sàng làm việc.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
        RandomRestartChallenge(
            id = "single-tasking-pause",
            category = RandomRestartCategory.MIND,
            title = "Single-Tasking Pause",
            titleVi = "Dừng đa nhiệm",
            description = "Choose one thing to focus on and let the rest wait.",
            descriptionVi = "Chọn một việc để tập trung và để phần còn lại chờ.",
            instructions = listOf(
                "Name the one task that matters most right now.",
                "Say out loud what you will ignore for the next few minutes.",
                "Close the extra windows and return to that one task.",
            ),
            instructionsVi = listOf(
                "Gọi tên một việc quan trọng nhất lúc này.",
                "Nói to điều bạn sẽ bỏ qua trong vài phút tới.",
                "Đóng các cửa sổ thừa và quay lại việc đó.",
            ),
            durationSeconds = 180,
            rewardXp = 10,
            difficulty = "light",
        ),
    )

    fun dateKey(nowMs: Long = System.currentTimeMillis()): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowMs))

    fun createEmptySession(dateKey: String): RandomRestartSession =
        RandomRestartSession(dateKey = dateKey)

    private fun applyDateRollover(
        session: RandomRestartSession,
        dateKey: String,
    ): RandomRestartSession =
        if (session.dateKey == dateKey) session
        else session.copy(dateKey = dateKey, completedToday = 0)

    private fun clampRandom(value: Double): Double = when {
        !value.isFinite() -> 0.0
        value <= 0.0 -> 0.0
        value >= 1.0 -> 0.999999999
        else -> value
    }

    private fun isChallengeAvailable(
        challenge: RandomRestartChallenge,
        disabledIds: Set<String>,
        disabledFeatures: Set<MoodRecoveryLinkedFeature>,
    ): Boolean {
        if (!challenge.enabled) return false
        if (challenge.id in disabledIds) return false
        val linked = challenge.linkedFeature
        if (linked != null && linked in disabledFeatures) return false
        return true
    }

    /**
     * Pick a challenge with weighted categories. Challenges in [recentIds] are
     * skipped when at least one other challenge is available.
     */
    fun pickChallenge(
        challenges: List<RandomRestartChallenge> = CHALLENGES,
        recentIds: List<String> = emptyList(),
        disabledIds: Set<String> = emptySet(),
        disabledFeatures: Set<MoodRecoveryLinkedFeature> = emptySet(),
        weights: Map<RandomRestartCategory, Double> = CATEGORY_WEIGHTS,
        random: () -> Double = { Math.random() },
    ): RandomRestartChallenge? {
        val pool = challenges.filter { isChallengeAvailable(it, disabledIds, disabledFeatures) }
        if (pool.isEmpty()) return null

        val recent = recentIds.toSet()
        val fresh = pool.filter { it.id !in recent }
        val candidates = if (fresh.isNotEmpty()) fresh else pool

        val byCategory = LinkedHashMap<RandomRestartCategory, MutableList<RandomRestartChallenge>>()
        for (challenge in candidates) {
            byCategory.getOrPut(challenge.category) { mutableListOf() }.add(challenge)
        }

        val weighted = mutableListOf<Pair<RandomRestartCategory, Double>>()
        for (category in RandomRestartCategory.entries) {
            val weight = weights[category] ?: CATEGORY_WEIGHTS[category] ?: 0.0
            if (byCategory.containsKey(category) && weight.isFinite() && weight > 0.0) {
                weighted.add(category to weight)
            }
        }
        if (weighted.isEmpty()) {
            val index = (clampRandom(random()) * candidates.size).toInt().coerceIn(0, candidates.lastIndex)
            return candidates.getOrNull(index)
        }

        val totalWeight = weighted.sumOf { it.second }
        var roll = clampRandom(random()) * totalWeight
        var chosen = weighted.last().first
        for ((category, weight) in weighted) {
            if (roll < weight) {
                chosen = category
                break
            }
            roll -= weight
        }
        val categoryPool = byCategory[chosen] ?: candidates
        val index = (clampRandom(random()) * categoryPool.size).toInt().coerceIn(0, categoryPool.lastIndex)
        return categoryPool.getOrNull(index)
    }

    fun rollNext(
        session: RandomRestartSession,
        dateKey: String,
        challenges: List<RandomRestartChallenge> = CHALLENGES,
        disabledIds: Set<String> = emptySet(),
        disabledFeatures: Set<MoodRecoveryLinkedFeature> = emptySet(),
        weights: Map<RandomRestartCategory, Double> = CATEGORY_WEIGHTS,
        random: () -> Double = { Math.random() },
    ): RollChallengeResult {
        val base = applyDateRollover(session, dateKey)
        val challenge = pickChallenge(
            challenges = challenges,
            recentIds = base.recentIds,
            disabledIds = disabledIds,
            disabledFeatures = disabledFeatures,
            weights = weights,
            random = random,
        ) ?: return RollChallengeResult(base, null)

        val recent = (listOf(challenge.id) + base.recentIds.filter { it != challenge.id })
            .take(RECENT_LIMIT)
        return RollChallengeResult(
            session = base.copy(
                stage = RandomRestartStage.CHALLENGE,
                challengeId = challenge.id,
                challengeStartedAtMs = null,
                recentIds = recent,
            ),
            challenge = challenge,
        )
    }

    fun markReady(session: RandomRestartSession, nowMs: Long): RandomRestartSession {
        if (session.stage != RandomRestartStage.CHALLENGE || session.challengeId == null) return session
        if (session.challengeStartedAtMs != null) return session
        return session.copy(challengeStartedAtMs = nowMs)
    }

    fun completeChallenge(session: RandomRestartSession, dateKey: String): RandomRestartSession {
        if (session.stage != RandomRestartStage.CHALLENGE || session.challengeId == null) return session
        val base = applyDateRollover(session, dateKey)
        return base.copy(
            stage = RandomRestartStage.COMPLETE,
            challengeStartedAtMs = null,
            completedToday = base.completedToday + 1,
        )
    }

    /** Finish the recovery flow and return to idle. Keeps today's history and completed count. */
    fun returnToIdle(session: RandomRestartSession, dateKey: String): RandomRestartSession {
        val base = applyDateRollover(session, dateKey)
        return base.copy(
            stage = RandomRestartStage.IDLE,
            challengeId = null,
            challengeStartedAtMs = null,
        )
    }

    fun findChallenge(
        id: String?,
        challenges: List<RandomRestartChallenge> = CHALLENGES,
    ): RandomRestartChallenge? = challenges.firstOrNull { it.id == id }

    /** Prefer an in-progress task, then a task in today's plan, then the first open task. */
    fun pickPreferredContinuationTask(tasks: List<RestartContinuationTask>): RestartContinuationTask? {
        val open = tasks.filter { it.status == "todo" || it.status == "in_progress" }
        if (open.isEmpty()) return null
        return open.firstOrNull { it.status == "in_progress" }
            ?: open.firstOrNull { it.inTodayPlan }
            ?: open.first()
    }

    /** Versioned, line-based format so parsing stays testable on plain JVM tests. */
    fun serializeSession(session: RandomRestartSession): String = listOf(
        "v${session.version}",
        session.dateKey,
        session.stage.key,
        session.challengeId ?: "-",
        session.challengeStartedAtMs?.toString() ?: "-",
        session.completedToday.toString(),
        session.recentIds.joinToString(","),
    ).joinToString("\n")

    fun parseSession(raw: String?, dateKey: String): RandomRestartSession? {
        if (raw.isNullOrBlank()) return null
        val lines = raw.split("\n")
        if (lines.size != 7) return null
        if (lines[0] != "v1") return null

        val stage = RandomRestartStage.entries.firstOrNull { it.key == lines[2] } ?: return null
        val challengeId = if (lines[3] == "-") null else lines[3].takeIf { it.isNotBlank() }
        if (stage == RandomRestartStage.IDLE && challengeId != null) return null
        if (stage != RandomRestartStage.IDLE && challengeId == null) return null

        val startedAt = if (lines[4] == "-") {
            null
        } else {
            val parsed = lines[4].toLongOrNull() ?: return null
            if (parsed <= 0L) return null
            parsed
        }
        if (stage != RandomRestartStage.CHALLENGE && startedAt != null) return null

        val completed = lines[5].toIntOrNull() ?: return null
        if (completed < 0) return null

        val rawRecent = if (lines[6].isBlank()) emptyList() else lines[6].split(",")
        if (rawRecent.any { it.isBlank() }) return null

        val storedDateKey = lines[1].takeIf { it.isNotBlank() } ?: dateKey
        val session = RandomRestartSession(
            version = 1,
            dateKey = storedDateKey,
            stage = stage,
            challengeId = challengeId,
            challengeStartedAtMs = startedAt,
            recentIds = rawRecent.distinct().take(RECENT_LIMIT),
            completedToday = completed,
        )
        return applyDateRollover(session, dateKey)
    }
}

/** SharedPreferences persistence for the Random Restart session. */
object RandomRestartStore {
    fun load(context: Context, dateKey: String): RandomRestartSession? {
        val raw = context
            .getSharedPreferences(RandomRestartEngine.STORAGE_PREFS, Context.MODE_PRIVATE)
            .getString(RandomRestartEngine.STORAGE_KEY, null)
        return RandomRestartEngine.parseSession(raw, dateKey)
    }

    fun save(context: Context, session: RandomRestartSession) {
        context
            .getSharedPreferences(RandomRestartEngine.STORAGE_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(RandomRestartEngine.STORAGE_KEY, RandomRestartEngine.serializeSession(session))
            .apply()
    }

    fun clear(context: Context) {
        context
            .getSharedPreferences(RandomRestartEngine.STORAGE_PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(RandomRestartEngine.STORAGE_KEY)
            .apply()
    }
}
