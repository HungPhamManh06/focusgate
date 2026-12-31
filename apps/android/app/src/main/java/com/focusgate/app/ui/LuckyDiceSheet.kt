package com.focusgate.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.CoinWalletClient
import com.focusgate.app.util.TaiXiuDice
import com.focusgate.app.util.TaiXiuEngine
import com.focusgate.app.util.TaiXiuHistoryEntry
import com.focusgate.app.util.TaiXiuOutcome
import com.focusgate.app.util.TaiXiuRound
import com.focusgate.app.util.TaiXiuSide
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.hypot

private enum class LuckyPhase { IDLE, DROPPING, COVERING, SUSPENSE, BETTING, REVEALING, RESULT }
private enum class LuckyDrawer { NONE, RULES, STATS, HISTORY }

private val LUCKY_CHIPS = listOf(1, 5, 10, 25, 50, 100, 250, 500)
private val LUCKY_BASE_ROUND_ID = 934042
private val LUCKY_SPIN_FACES = listOf(1, 3, 5)

internal val LUCKY_PIPS: Map<Int, Set<Int>> = mapOf(
    1 to setOf(4),
    2 to setOf(0, 8),
    3 to setOf(0, 4, 8),
    4 to setOf(0, 2, 6, 8),
    5 to setOf(0, 2, 4, 6, 8),
    6 to setOf(0, 2, 3, 5, 6, 8),
)

// Triangle formation inside the circular dish (offsets in dp from dish top-left).
private val LUCKY_DICE_SLOTS: List<Pair<Dp, Dp>> = listOf(
    58.dp to 12.dp,
    22.dp to 68.dp,
    94.dp to 68.dp,
)
private val LUCKY_DIE_SIZE = 34.dp
private val LUCKY_DISH_SIZE = 150.dp

private val GOLD_TEXT = Brush.verticalGradient(
    listOf(Color(0xFFFFF7DC), Color(0xFFF7CD76), Color(0xFFC7862D)),
)
private val TAI_TEXT = Brush.verticalGradient(
    listOf(Color(0xFFFEF08A), Color(0xFFE5B557), Color(0xFF8A5D1C)),
)
private val TAI_TEXT_ACTIVE = Brush.verticalGradient(
    listOf(Color(0xFFFFFBEB), Color(0xFFFDE047), Color(0xFFD97706)),
)
private val XIU_TEXT = Brush.verticalGradient(
    listOf(Color(0xFFF8FAFC), Color(0xFFCBD5E1), Color(0xFF64748B)),
)
private val XIU_TEXT_ACTIVE = Brush.verticalGradient(
    listOf(Color(0xFFFFFFFF), Color(0xFFE0F2FE), Color(0xFF7DD3FC)),
)

@Composable
fun LuckyDiceSheetContent(
    isVi: Boolean,
    onCoinsChanged: (Int) -> Unit,
    onDismiss: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var phase by remember { mutableStateOf(LuckyPhase.IDLE) }
    var dice by remember { mutableStateOf(TaiXiuDice(6, 5, 3)) }
    var roundKey by remember { mutableIntStateOf(0) }
    var countdown by remember { mutableIntStateOf(TaiXiuEngine.SUSPENSE_SECONDS) }
    var result by remember { mutableStateOf<TaiXiuRound?>(null) }
    var coins by remember { mutableIntStateOf(AgentPreferences.getSanctuaryCoins(context)) }
    var betText by remember { mutableStateOf("10") }
    var selectedSide by remember { mutableStateOf<TaiXiuSide?>(null) }
    var history by remember { mutableStateOf(TaiXiuEngine.loadHistory(context)) }
    var roundSequence by remember { mutableIntStateOf(TaiXiuEngine.peekRoundSequence(context) + 1) }
    var sessionRounds by remember { mutableIntStateOf(0) }
    var sessionWins by remember { mutableIntStateOf(0) }
    var sessionNet by remember { mutableIntStateOf(0) }
    var drawer by remember { mutableStateOf(LuckyDrawer.NONE) }
    var soundEnabled by remember { mutableStateOf(true) }
    var useServer by remember { mutableStateOf(false) }
    var serverRoundId by remember { mutableStateOf<String?>(null) }
    var serverBusy by remember { mutableStateOf(false) }
    // The wallet is settled the moment the bet lands (so closing the sheet cannot lose it), but
    // the result stays hidden until the player lifts the bowl, exactly like the web game.
    var pendingOutcome by remember { mutableStateOf<TaiXiuOutcome.Settled?>(null) }
    var pendingSide by remember { mutableStateOf<TaiXiuSide?>(null) }
    // Balance the shared server reports for the pending round (null on the local wallet).
    var pendingServerBalance by remember { mutableStateOf<Int?>(null) }
    // Floating "+20 🪙" / "-10 🪙" next to the wallet, and the pop of the wallet badge.
    var coinDelta by remember { mutableStateOf<Int?>(null) }
    val coinDeltaProgress = remember { Animatable(0f) }
    val coinPulse = remember { Animatable(1f) }
    var bowlDragX by remember { mutableFloatStateOf(0f) }
    var bowlDragY by remember { mutableFloatStateOf(0f) }
    var revealed by remember { mutableStateOf(false) }
    DisposableEffect(Unit) {
        onDispose {
            // Sheet closed before the bowl was lifted: still credit the win and record the
            // finished round, otherwise the 2x payout would be dropped on the floor.
            pendingOutcome?.let { o ->
                runCatching {
                    val target = pendingServerBalance
                        ?: (AgentPreferences.getSanctuaryCoins(context) + o.round.payout)
                    AgentPreferences.setSanctuaryCoinsFromNative(context, target)
                    onCoinsChanged(target)
                }
                val nowMs = System.currentTimeMillis()
                runCatching {
                    TaiXiuEngine.appendHistory(
                        context,
                        TaiXiuHistoryEntry(
                            id = "tx-$nowMs-${o.round.sum}",
                            sum = o.round.sum,
                            result = o.round.result,
                            atMs = nowMs,
                        ),
                    )
                }
            }
        }
    }
    fun sfx(block: () -> Unit) {
        if (!soundEnabled) return
        runCatching(block)
    }

    val parsedBet = betText.toIntOrNull()
    val betTooLow = parsedBet == null || parsedBet < TaiXiuEngine.MIN_BET
    val betTooHigh = parsedBet != null && parsedBet > coins
    val canAdjustStake =
        (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) && coins >= TaiXiuEngine.MIN_BET
    val canStart = coins >= TaiXiuEngine.MIN_BET && (phase == LuckyPhase.IDLE || phase == LuckyPhase.RESULT)
    val canBet =
        phase == LuckyPhase.BETTING && coins >= TaiXiuEngine.MIN_BET && parsedBet != null && !betTooLow && !betTooHigh && !serverBusy

    fun setBet(amount: Int) {
        if (!canAdjustStake) return
        betText = amount.coerceAtLeast(TaiXiuEngine.MIN_BET).toString()
    }

    fun startRound() {
        if (!canStart) return
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        sfx { LuckySfx.dicePourAndSlam() }
        pendingOutcome = null
        pendingSide = null
        pendingServerBalance = null
        revealed = false
        bowlDragX = 0f
        bowlDragY = 0f
        dice = TaiXiuEngine.rollDice()
        result = null
        selectedSide = null
        betText = betText.ifBlank { "10" }
        serverRoundId = null
        roundSequence = TaiXiuEngine.nextRoundSequence(context)
        if (useServer) {
            scope.launch {
                val round = withContext(Dispatchers.IO) { CoinWalletClient.startRound(context) }
                serverRoundId = round?.roundId
            }
        }
        roundKey += 1
    }

    /** Pops the wallet badge and floats the amount that just left / entered the wallet. */
    fun flashCoinDelta(amount: Int) {
        if (amount == 0) return
        coinDelta = amount
        scope.launch {
            runCatching {
                coinPulse.snapTo(1f)
                coinPulse.animateTo(1.18f, tween(130))
                coinPulse.animateTo(1f, tween(240))
            }
        }
        scope.launch {
            runCatching {
                coinDeltaProgress.snapTo(0f)
                coinDeltaProgress.animateTo(1f, tween(1_200, easing = LinearEasing))
            }
            coinDelta = null
        }
    }

    /**
     * Stores the settled round. The stake already left the wallet when the bet was placed, so
     * nothing is written here: the win (2x the stake) is credited when the bowl is lifted.
     */
    fun commitSettled(outcome: TaiXiuOutcome.Settled, side: TaiXiuSide, serverBalance: Int? = null) {
        // Show exactly the faces this round was settled with. Without this the dish kept the
        // dice rolled locally on the phone while the payout used the server roll, so the bowl
        // could reveal a Tài-looking 11 above a "XỈU 10" result and a lost stake.
        dice = outcome.round.dice
        val bet = outcome.round.stake
        betText = if (coins <= 0) "0" else minOf(bet, coins).toString()
        selectedSide = side
        result = null
        pendingOutcome = outcome
        pendingServerBalance = serverBalance
        pendingSide = side
        revealed = false
        bowlDragX = 0f
        bowlDragY = 0f
        phase = LuckyPhase.REVEALING
        sfx { LuckySfx.tabSwitch() }
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
    }

    /** Lift the bowl (flung along [dirX]/[dirY]) and show the result. */
    fun finalizeReveal(dirX: Float, dirY: Float) {
        val outcome = pendingOutcome ?: return
        if (revealed) return
        revealed = true
        scope.launch {
            sfx { LuckySfx.tabSwitch() }
            val len = hypot(dirX, dirY)
            val ux = if (len < 1f) 0f else dirX / len
            val uy = if (len < 1f) -1f else dirY / len
            val flingPx = context.resources.displayMetrics.density * 210f
            val startX = bowlDragX
            val startY = bowlDragY
            animate(0f, 1f, animationSpec = tween(320, easing = FastOutLinearInEasing)) { p, _ ->
                bowlDragX = startX + (ux * flingPx - startX) * p
                bowlDragY = startY + (uy * flingPx - startY) * p
            }
            val nowMs = System.currentTimeMillis()
            history = TaiXiuEngine.appendHistory(
                context,
                TaiXiuHistoryEntry(
                    id = "tx-$nowMs-${outcome.round.sum}",
                    sum = outcome.round.sum,
                    result = outcome.round.result,
                    atMs = nowMs,
                ),
            )
            sessionRounds += 1
            if (outcome.round.won) sessionWins += 1
            sessionNet += outcome.round.net
            // Credit the win: 2x the stake lands back in the wallet (the stake itself was
            // already taken when the bet was placed). The server balance wins when we have it.
            val target = pendingServerBalance ?: (coins + outcome.round.payout)
            pendingOutcome = null
            pendingServerBalance = null
            if (target != coins) {
                coins = AgentPreferences.setSanctuaryCoinsFromNative(context, target)
                onCoinsChanged(coins)
            }
            if (outcome.round.won) flashCoinDelta(outcome.round.payout)
            result = outcome.round
            phase = LuckyPhase.RESULT
            if (outcome.round.won) sfx { LuckySfx.win() } else sfx { LuckySfx.loss() }
            haptic.performHapticFeedback(
                if (outcome.round.won) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove,
            )
        }
    }

    fun submitGuess(side: TaiXiuSide) {
        if (serverBusy || !canBet) return
        val bet = parsedBet ?: return
        if (TaiXiuEngine.placeBet(coins, bet) == null) return
        serverBusy = true
        scope.launch {
            // Make sure a signed-in user is on the server wallet before betting.
            if (!useServer && !AgentPreferences.getAccessToken(context).isNullOrBlank()) {
                val wallet = withContext(Dispatchers.IO) { CoinWalletClient.migrateLocal(context, coins) }
                if (wallet != null) {
                    useServer = true
                    val synced = AgentPreferences.setSanctuaryCoinsFromNative(context, wallet.balance)
                    coins = synced
                    onCoinsChanged(synced)
                }
            }

            // Escrow: the stake leaves the wallet the moment the bet is placed, so the win can
            // be paid back as 2x the stake when the bowl is lifted.
            val afterStake = TaiXiuEngine.placeBet(coins, bet)
            if (afterStake == null) {
                serverBusy = false
                return@launch
            }
            val localOutcome = TaiXiuEngine.settleFromEscrow(afterStake, side, bet, dice)
                as? TaiXiuOutcome.Settled
            if (localOutcome == null) {
                serverBusy = false
                return@launch
            }
            coins = AgentPreferences.setSanctuaryCoinsFromNative(context, afterStake)
            onCoinsChanged(coins)
            flashCoinDelta(-bet)
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)

            var roundId = serverRoundId
            if (useServer && roundId == null) {
                val round = withContext(Dispatchers.IO) { CoinWalletClient.startRound(context) }
                roundId = round?.roundId
                serverRoundId = roundId
            }

            if (!useServer || roundId == null) {
                if (useServer) useServer = false
                serverBusy = false
                commitSettled(localOutcome, side)
                return@launch
            }

            val idempotencyKey = "tx-android-${System.currentTimeMillis()}-${(1000..9999).random()}"
            val response = withContext(Dispatchers.IO) {
                CoinWalletClient.bet(context, roundId!!, side, bet, idempotencyKey)
            }
            if (response == null || response.dice.size != 3) {
                // Reconcile with the server when it is reachable; otherwise fall
                // back to the local wallet for this round.
                val wallet = withContext(Dispatchers.IO) { CoinWalletClient.fetchWallet(context) }
                if (wallet != null) {
                    val synced = AgentPreferences.setSanctuaryCoinsFromNative(context, wallet.balance)
                    coins = synced
                    onCoinsChanged(synced)
                    serverBusy = false
                    return@launch
                }
                useServer = false
                serverBusy = false
                commitSettled(localOutcome, side)
                return@launch
            }
            // The faces returned by the server are the round. Everything the player sees
            // (sum, Tài/Xỉu, win, payout) is recomputed from them, so the dice under the
            // bowl always add up to the headline result and to the coin change.
            val serverDice = TaiXiuEngine.sanitizeDice(response.dice)
            val settled = serverDice?.let { faces ->
                TaiXiuEngine.settleServerRound(response.balance, side, bet, faces)
            } as? TaiXiuOutcome.Settled
            serverBusy = false
            if (settled == null) {
                // Broken payload: never show a made-up round, just re-read the wallet.
                val wallet = withContext(Dispatchers.IO) { CoinWalletClient.fetchWallet(context) }
                if (wallet != null) {
                    val synced = AgentPreferences.setSanctuaryCoinsFromNative(context, wallet.balance)
                    coins = synced
                    onCoinsChanged(synced)
                }
                return@launch
            }
            commitSettled(settled, side, response.balance)
        }
    }

    // Shared server wallet for signed-in users; signed-out users stay on the local wallet.
    // Retry a few times so a slow first request does not silently leave the game
    // on the local wallet.
    LaunchedEffect(Unit) {
        if (AgentPreferences.getAccessToken(context).isNullOrBlank()) return@LaunchedEffect
        for (attempt in 0 until 4) {
            val wallet = withContext(Dispatchers.IO) { CoinWalletClient.migrateLocal(context, coins) }
            if (wallet != null) {
                useServer = true
                if (wallet.balance != coins) {
                    val synced = AgentPreferences.setSanctuaryCoinsFromNative(context, wallet.balance)
                    coins = synced
                    onCoinsChanged(synced)
                }
                return@LaunchedEffect
            }
            delay(1000)
        }
    }

    // Round sequence: drop (480ms) -> bowl cover (210ms) -> 15s suspense -> betting opens.
    LaunchedEffect(roundKey) {
        if (roundKey == 0) return@LaunchedEffect
        phase = LuckyPhase.DROPPING
        delay(480)
        phase = LuckyPhase.COVERING
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        delay(210)
        countdown = TaiXiuEngine.SUSPENSE_SECONDS
        phase = LuckyPhase.SUSPENSE
        while (countdown > 0) {
            delay(1_000)
            countdown -= 1
        }
        if (phase == LuckyPhase.SUSPENSE) {
            phase = LuckyPhase.BETTING
            sfx { LuckySfx.tabSwitch() }
        }
    }

    // Fallback: if the player never lifts the bowl, open it automatically after 10 seconds.
    LaunchedEffect(phase, roundKey) {
        if (phase != LuckyPhase.REVEALING) return@LaunchedEffect
        delay(10_000)
        finalizeReveal(bowlDragX, bowlDragY)
    }

    val pouring = phase == LuckyPhase.DROPPING || phase == LuckyPhase.COVERING
    val bowlWobbleActive = phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING
    // Only run infinite animations while they are visible.
    val wobble: Float = if (bowlWobbleActive) {
        val t = rememberInfiniteTransition(label = "bowl-wobble")
        t.animateFloat(
            initialValue = -2.5f,
            targetValue = 2.5f,
            animationSpec = infiniteRepeatable(tween(650, easing = FastOutSlowInEasing), RepeatMode.Reverse),
            label = "wobble",
        ).value
    } else 0f
    val drop = remember { Animatable(1f) }
    LaunchedEffect(roundKey) {
        if (roundKey == 0) return@LaunchedEffect
        drop.snapTo(0f)
        drop.animateTo(1f, tween(480, easing = LinearOutSlowInEasing))
    }

    val bowlOffsetY by animateFloatAsState(
        targetValue = when (phase) {
            LuckyPhase.IDLE, LuckyPhase.DROPPING -> -170f
            LuckyPhase.COVERING, LuckyPhase.SUSPENSE, LuckyPhase.BETTING -> 0f
            LuckyPhase.REVEALING, LuckyPhase.RESULT -> 0f
        },
        animationSpec = tween(if (phase == LuckyPhase.COVERING) 210 else 320, easing = FastOutSlowInEasing),
        label = "bowlY",
    )
    val bowlAlpha by animateFloatAsState(
        targetValue = when (phase) {
            LuckyPhase.COVERING, LuckyPhase.SUSPENSE, LuckyPhase.BETTING, LuckyPhase.REVEALING -> 1f
            else -> 0f
        },
        animationSpec = tween(220),
        label = "bowlAlpha",
    )
    val density = LocalDensity.current

    val taiCount = history.count { it.result == TaiXiuSide.TAI }
    val xiuCount = history.size - taiCount
    val roundDisplayId = "#${LUCKY_BASE_ROUND_ID + roundSequence}"

    val centerPlaqueText = when (phase) {
        LuckyPhase.DROPPING -> tr("POURING DICE...", "ĐANG ĐỔ XÚC XẮC...")
        LuckyPhase.COVERING -> tr("COVERING BOWL...", "ĐANG ÚP BÁT...")
        LuckyPhase.SUSPENSE -> tr("OPEN IN ${countdown}s", "CHỜ MỞ CƯỢC · ${countdown}s")
        LuckyPhase.BETTING -> when {
            selectedSide != null -> {
                val sideLabel = if (selectedSide == TaiXiuSide.TAI) "TÀI" else "XỈU"
                val stake = if (!betTooLow && !betTooHigh) parsedBet ?: 0 else 0
                tr("$sideLabel · $stake 🪙", "CHỌN $sideLabel · $stake 🪙")
            }
            else -> tr("PICK TÀI OR XỈU", "CHỌN TÀI HOẶC XỈU")
        }
        LuckyPhase.REVEALING -> tr("DRAG BOWL TO OPEN", "KÉO BÁT ĐỂ MỞ")
        LuckyPhase.RESULT -> result?.let { r ->
            // A win credits the payout (2x the stake) on top of the escrow balance; a loss
            // keeps the stake that already left the wallet at bet time.
            val sign = if (r.won) "+${r.payout}" else "-${r.stake}"
            "$sign 🪙 · ${if (r.result == TaiXiuSide.TAI) "TÀI" else "XỈU"} ${r.sum}"
        } ?: ""
        LuckyPhase.IDLE -> tr("TAP DISH TO ROLL", "CHẠM BÁT ĐỂ LẮC")
    }

    // Keep the sheet at one constant, near-full height for every phase so it never shrinks
    // when a new round starts (countdown bar, bet panel and result panel come and go).
    val minSheetHeight = (LocalConfiguration.current.screenHeightDp * 0.9f).dp
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = minSheetHeight)
            .background(Color(0xFF0C0705))
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 10.dp),
    ) {
        // TOP CREST
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = tr("🎲 Lucky Dice", "🎲 Xúc Xắc May Rủi"),
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color(0xFFF3D492),
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xFF1A100B))
                    .border(1.dp, Color(0xFFD4AF6A).copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
            Text(
                text = "TÀI XỈU",
                style = TextStyle(brush = GOLD_TEXT),
                fontSize = 24.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 2.sp,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box {
                    Text(
                        text = "🪙 $coins",
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (coinDelta != null && coinDelta!! < 0) Color(0xFFFCA5A5) else Color(0xFFFDE68A),
                        modifier = Modifier
                            .graphicsLayer {
                                scaleX = coinPulse.value
                                scaleY = coinPulse.value
                            }
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xFF1E1209))
                            .border(1.dp, Color(0xFFD4AF6A).copy(alpha = 0.55f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                    coinDelta?.let { delta ->
                        Text(
                            text = if (delta > 0) "+$delta 🪙" else "−${-delta} 🪙",
                            fontFamily = FontFamily.Monospace,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Black,
                            color = if (delta > 0) Color(0xFF34D399) else Color(0xFFFB7185),
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .graphicsLayer {
                                    // `density` here is the LocalDensity object captured above (it shadows
                                    // GraphicsLayerScope.density), so ask the scope for the float scale.
                                    translationY = (10f + 16f * coinDeltaProgress.value) * this.density
                                    alpha = (1f - coinDeltaProgress.value).coerceIn(0f, 1f)
                                },
                        )
                    }
                }
                Text(
                    text = if (soundEnabled) "🔊" else "🔇",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFFF3D492),
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(Color(0xFF1A100A))
                        .border(1.dp, Color(0xFFD8B068).copy(alpha = 0.8f), CircleShape)
                        .clickable {
                            soundEnabled = !soundEnabled
                        }
                        .padding(horizontal = 9.dp, vertical = 8.dp),
                )
                Text(
                    text = "✕",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFFF3D492),
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(Color(0xFF1A100A))
                        .border(1.dp, Color(0xFFD8B068).copy(alpha = 0.8f), CircleShape)
                        .clickable { onDismiss() }
                        .padding(horizontal = 11.dp, vertical = 8.dp),
                )
            }
        }

        Text(
            text = roundDisplayId,
            fontFamily = FontFamily.Monospace,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            color = Color(0xFFF3D492),
            modifier = Modifier
                .align(Alignment.CenterHorizontally)
                .padding(top = 4.dp)
                .clip(RoundedCornerShape(topStart = 10.dp, topEnd = 10.dp))
                .background(Color(0xFF1F120C))
                .border(1.dp, Color(0xFFC99B56).copy(alpha = 0.7f), RoundedCornerShape(topStart = 10.dp, topEnd = 10.dp))
                .padding(horizontal = 12.dp, vertical = 2.dp),
        )

        val signedInEmail = AgentPreferences.getUserEmail(context)
        val hasToken = !AgentPreferences.getAccessToken(context).isNullOrBlank()
        val syncErrorLabel = CoinWalletClient.lastSyncError
        val syncStatusText = when {
            !hasToken -> tr(
                "⚠️ Not signed in — using local wallet on this phone.",
                "⚠️ Chưa đăng nhập — đang dùng ví local trên điện thoại.",
            )
            useServer -> tr(
                "☁️ Synced with server (${signedInEmail ?: "account"}) · shared with Web.",
                "☁️ Đã đồng bộ Server (${signedInEmail ?: "tài khoản"}) · dùng chung với Web.",
            )
            else -> tr(
                "⚠️ Server sync offline (${syncErrorLabel ?: "retrying..."}) — tap to retry.",
                "⚠️ Chưa nối được Server (${syncErrorLabel ?: "đang thử lại..."}) — chạm để thử lại.",
            )
        }
        Text(
            text = syncStatusText,
            fontSize = 9.sp,
            lineHeight = 12.sp,
            color = if (useServer) Color(0xFF86EFAC) else Color(0xFFFCD34D),
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .clickable(enabled = hasToken && !useServer) {
                    scope.launch {
                        val wallet = withContext(Dispatchers.IO) { CoinWalletClient.syncWallet(context) }
                        if (wallet != null) {
                            useServer = true
                            val synced = AgentPreferences.setSanctuaryCoinsFromNative(context, wallet.balance)
                            coins = synced
                            onCoinsChanged(synced)
                        }
                    }
                }
                .padding(top = 6.dp, start = 4.dp, end = 4.dp),
        )

        // MAIN CASINO TABLE FRAME
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 2.dp)
                .clip(RoundedCornerShape(28.dp))
                .background(
                    Brush.verticalGradient(listOf(Color(0xFF5C3E21), Color(0xFF342112), Color(0xFF4A3119))),
                )
                .border(2.dp, Color(0xFFE3BE7A).copy(alpha = 0.75f), RoundedCornerShape(28.dp))
                .padding(6.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(
                        Brush.verticalGradient(listOf(Color(0xFF2A1A10), Color(0xFF130B07), Color(0xFF1F130B))),
                    )
                    .padding(8.dp),
            ) {
                // PERIMETER MEDALLION BUTTONS
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        MedallionButton("📊", drawer == LuckyDrawer.STATS) {
                            drawer = if (drawer == LuckyDrawer.STATS) LuckyDrawer.NONE else LuckyDrawer.STATS
                        }
                        MedallionButton("❓", drawer == LuckyDrawer.RULES) {
                            drawer = if (drawer == LuckyDrawer.RULES) LuckyDrawer.NONE else LuckyDrawer.RULES
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        MedallionButton("🏆", drawer == LuckyDrawer.STATS) {
                            drawer = if (drawer == LuckyDrawer.STATS) LuckyDrawer.NONE else LuckyDrawer.STATS
                        }
                        MedallionButton("📜", drawer == LuckyDrawer.HISTORY) {
                            drawer = if (drawer == LuckyDrawer.HISTORY) LuckyDrawer.NONE else LuckyDrawer.HISTORY
                        }
                    }
                }

                Spacer(Modifier.height(6.dp))

                // 3-COLUMN STAGE: [TÀI] [DISH] [XỈU]
                BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                    val compact = maxWidth < 300.dp
                    val dishSize = if (compact) 112.dp else 132.dp
                    val dieSize = if (compact) 32.dp else 40.dp
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SidePanel(
                            side = TaiXiuSide.TAI,
                            isVi = isVi,
                            selected = selectedSide == TaiXiuSide.TAI,
                            phase = phase,
                            result = result,
                            parsedBet = parsedBet,
                            enabled = (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) && !betTooHigh && !betTooLow,
                            canSubmit = phase == LuckyPhase.BETTING && selectedSide == TaiXiuSide.TAI && canBet,
                            modifier = Modifier.weight(1f),
                            onSelect = {
                                if (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) {
                                    if (selectedSide == TaiXiuSide.TAI && phase == LuckyPhase.BETTING && canBet) {
                                        submitGuess(TaiXiuSide.TAI)
                                    } else {
                                        selectedSide = TaiXiuSide.TAI
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                }
                            },
                        )

                        // CENTER DISH
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .padding(horizontal = 3.dp)
                                .weight(1.25f),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                            Box(
                                modifier = Modifier
                                    .size(dishSize + 14.dp)
                                    .clip(CircleShape)
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(Color(0xFFFCE6A4), Color(0xFFB88644), Color(0xFF4A3014)),
                                        ),
                                    )
                                    .clickable(enabled = canStart) { startRound() }
                                    .padding(7.dp),
                            ) {
                                val dishPx = with(density) { dishSize.toPx() }
                                Box(
                                    modifier = Modifier
                                        .size(dishSize)
                                        .clip(CircleShape)
                                        .background(
                                            Brush.radialGradient(
                                                colors = listOf(Color(0xFF2E1B16), Color(0xFF140A08), Color(0xFF060202)),
                                                center = Offset(dishPx * 0.48f, dishPx * 0.42f),
                                                radius = dishPx * 0.75f,
                                            ),
                                        )
                                        .border(2.dp, Color(0xFFDA9D5C).copy(alpha = 0.4f), CircleShape),
                                ) {
                                    // Soft drop shadows under the three dice
                                    Canvas(modifier = Modifier.fillMaxSize()) {
                                        val diePx = with(density) { dieSize.toPx() }
                                        val dPx = dishSize.toPx()
                                        dice.values.forEachIndexed { index, _ ->
                                            val posX = when (index) {
                                                0 -> (dPx - diePx) / 2f
                                                1 -> dPx * 0.12f
                                                else -> dPx * 0.88f - diePx
                                            }
                                            val posY = if (index == 0) dPx * 0.08f else dPx * 0.45f
                                            drawOval(
                                                color = Color.Black.copy(alpha = 0.5f * drop.value),
                                                topLeft = Offset(posX + diePx * 0.1f, posY + diePx * 0.95f),
                                                size = Size(diePx * 0.9f, diePx * 0.34f),
                                            )
                                        }
                                    }

                                    // 3 real 3D dice in triangle formation (tumble while dropping, land on value)
                                    dice.values.forEachIndexed { index, value ->
                                        val tilt = when (index) {
                                            0 -> -10f
                                            1 -> 14f
                                            else -> -16f
                                        }
                                        val offsetX = when (index) {
                                            0 -> (dishSize - dieSize) / 2
                                            1 -> dishSize * 0.12f
                                            else -> dishSize * 0.88f - dieSize
                                        }
                                        val offsetY = if (index == 0) dishSize * 0.08f else dishSize * 0.45f
                                        val delayFactor = index * 0.12f
                                        val localDrop = ((drop.value - delayFactor) / (1f - delayFactor)).coerceIn(0f, 1f)
                                        val tumble = 1f - localDrop
                                        val dir = if (index % 2 == 0) 1f else -1f
                                        Box(
                                            modifier = Modifier
                                                .offset(x = offsetX, y = offsetY)
                                                .size(dieSize)
                                                .graphicsLayer {
                                                    val jump = tumble * with(density) { 120.dp.toPx() }
                                                    translationY = -jump
                                                    alpha = 0.35f + 0.65f * localDrop
                                                },
                                        ) {
                                            Dice3D(
                                                value = value,
                                                modifier = Modifier.size(dieSize),
                                                yawExtra = tumble * (540f + 90f * index) * dir,
                                                pitchExtra = tumble * (360f + 120f * index) * -dir,
                                                rollExtra = tumble * 200f * dir,
                                                tilt = tilt,
                                            )
                                        }
                                    }

                                }
                            }
                                    if (bowlAlpha > 0.01f) {
                                        Box(
                                            modifier = Modifier
                                                .size(dishSize)
                                                .graphicsLayer {
                                                    alpha = bowlAlpha
                                                    translationX = bowlDragX
                                                    translationY = with(density) { bowlOffsetY.dp.toPx() } + bowlDragY
                                                    rotationZ = if (bowlWobbleActive) wobble else 0f
                                                    cameraDistance = 12f * this.density
                                                }
                                                .pointerInput(phase, roundKey) {
                                                    if (phase != LuckyPhase.REVEALING) return@pointerInput
                                                    val threshold = dishSize.toPx() * 0.68f
                                                    detectDragGestures(
                                                        onDrag = { change, amount ->
                                                            change.consume()
                                                            if (revealed) return@detectDragGestures
                                                            bowlDragX += amount.x
                                                            bowlDragY += amount.y
                                                            if (hypot(bowlDragX, bowlDragY) >= threshold) {
                                                                finalizeReveal(bowlDragX, bowlDragY)
                                                            }
                                                        },
                                                        onDragEnd = {
                                                            if (revealed) return@detectDragGestures
                                                            if (hypot(bowlDragX, bowlDragY) >= threshold * 0.82f) {
                                                                finalizeReveal(bowlDragX, bowlDragY)
                                                            } else {
                                                                val sx = bowlDragX
                                                                val sy = bowlDragY
                                                                scope.launch {
                                                                    animate(1f, 0f, animationSpec = tween(180)) { p, _ ->
                                                                        if (!revealed) {
                                                                            bowlDragX = sx * p
                                                                            bowlDragY = sy * p
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                        },
                                                    )
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            BowlFace(
                                                modifier = Modifier.size(dishSize - 8.dp),
                                                highlighted = phase == LuckyPhase.REVEALING,
                                            )
                                            Box(
                                                modifier = Modifier
                                                    .size(if (compact) 44.dp else 54.dp)
                                                    .clip(CircleShape)
                                                    .background(
                                                        Brush.linearGradient(
                                                            listOf(Color(0xFF5D4022), Color(0xFF342010), Color(0xFF170C06)),
                                                        ),
                                                    )
                                                    .border(2.dp, Color(0xFFF2D492).copy(alpha = 0.75f), CircleShape),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                                    Text(
                                                        text = when (phase) {
                                                            LuckyPhase.SUSPENSE -> "${countdown}s"
                                                            LuckyPhase.BETTING -> "CƯỢC"
                                                            LuckyPhase.REVEALING -> "KÉO"
                                                            else -> "🎲"
                                                        },
                                                        fontFamily = FontFamily.Monospace,
                                                        fontSize = if (compact) 13.sp else 15.sp,
                                                        fontWeight = FontWeight.Black,
                                                        color = Color(0xFFFBBF24),
                                                    )
                                                    Text(
                                                        text = when (phase) {
                                                            LuckyPhase.SUSPENSE -> if (isVi) "CHỜ" else "WAIT"
                                                            LuckyPhase.BETTING -> if (isVi) "MỞ CỬA" else "OPEN"
                                                            LuckyPhase.REVEALING -> if (isVi) "MỞ BÁT" else "OPEN"
                                                            else -> "FOCUS"
                                                        },
                                                        fontSize = 8.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        letterSpacing = 1.sp,
                                                        color = Color(0xFFF5D58E).copy(alpha = 0.85f),
                                                    )
                                                }
                                            }
                                        }
                                    }
                            }

                            // CRIMSON-GOLD CENTER PLAQUE
                            Text(
                                text = centerPlaqueText,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = when {
                                    phase == LuckyPhase.RESULT && result?.won == true -> Color(0xFFFEF08A)
                                    phase == LuckyPhase.RESULT && result?.won == false -> Color(0xFFFECDD3)
                                    else -> Color(0xFFFDE68A)
                                },
                                textAlign = TextAlign.Center,
                                modifier = Modifier
                                    .offset(y = (-6).dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(Color(0xFF7F1D1D), Color(0xFF500D0D), Color(0xFF2D0505)),
                                        ),
                                    )
                                    .border(1.dp, Color(0xFFF2C879).copy(alpha = 0.85f), RoundedCornerShape(10.dp))
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            )
                        }

                        SidePanel(
                            side = TaiXiuSide.XIU,
                            isVi = isVi,
                            selected = selectedSide == TaiXiuSide.XIU,
                            phase = phase,
                            result = result,
                            parsedBet = parsedBet,
                            enabled = (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) && !betTooHigh && !betTooLow,
                            canSubmit = phase == LuckyPhase.BETTING && selectedSide == TaiXiuSide.XIU && canBet,
                            modifier = Modifier.weight(1f),
                            onSelect = {
                                if (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) {
                                    if (selectedSide == TaiXiuSide.XIU && phase == LuckyPhase.BETTING && canBet) {
                                        submitGuess(TaiXiuSide.XIU)
                                    } else {
                                        selectedSide = TaiXiuSide.XIU
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                }
                            },
                        )
                    }
                }

                // SUSPENSE COUNTDOWN BAR
                if (phase == LuckyPhase.SUSPENSE) {
                    Spacer(Modifier.height(6.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xFF0E0704))
                            .border(1.dp, Color(0xFF3A2A1D), RoundedCornerShape(999.dp)),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(countdown.toFloat() / TaiXiuEngine.SUSPENSE_SECONDS)
                                .height(6.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(Color(0xFFF59E0B), Color(0xFFFDE047), Color(0xFFFBBF24)),
                                    ),
                                ),
                        )
                    }
                }

                // BOTTOM BEAD ROAD TRACK (Cầu Tài/Xỉu)
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xFF0E0704))
                        .border(1.dp, Color(0xFF8D632D).copy(alpha = 0.65f), RoundedCornerShape(999.dp))
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (history.isEmpty()) {
                        Text(
                            text = tr(
                                "Roll dice to start the bead road!",
                                "Chưa có ván nào — hãy lắc xúc xắc để bắt đầu cầu!",
                            ),
                            fontSize = 9.sp,
                            color = Color(0xFFA68C65),
                            textAlign = TextAlign.Center,
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            history.take(18).reversed().forEachIndexed { idx, entry ->
                                val isTai = entry.result == TaiXiuSide.TAI
                                val isLatest = idx == history.take(18).size - 1
                                Box(
                                    modifier = Modifier
                                        .size(18.dp)
                                        .clip(CircleShape)
                                        .background(
                                            if (isTai) {
                                                Brush.verticalGradient(listOf(Color(0xFF2B2016), Color(0xFF080503)))
                                            } else {
                                                Brush.verticalGradient(listOf(Color(0xFFFFFFFF), Color(0xFFCBD5E1)))
                                            },
                                        )
                                        .border(
                                            width = if (isLatest) 2.dp else 1.dp,
                                            color = when {
                                                isLatest -> Color(0xFFFBBF24)
                                                isTai -> Color(0xFFF59E0B).copy(alpha = 0.6f)
                                                else -> Color.White.copy(alpha = 0.8f)
                                            },
                                            shape = CircleShape,
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = entry.sum.toString(),
                                        fontSize = 8.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isTai) Color(0xFFFCD34D) else Color(0xFF0F172A),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // CHIP BAR
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LUCKY_CHIPS.forEach { amount ->
                val disabled = !canAdjustStake || amount > coins
                val active = parsedBet == amount
                Text(
                    text = amount.toString(),
                    fontFamily = FontFamily.Monospace,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (active) Color(0xFF451A03) else Color(0xFFF3E1BD),
                    modifier = Modifier
                        .then(if (disabled) Modifier.graphicsLayer { alpha = 0.4f } else Modifier)
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            if (active) {
                                Brush.verticalGradient(listOf(Color(0xFFFCD34D), Color(0xFFD97706)))
                            } else {
                                Brush.verticalGradient(listOf(Color(0xFF332215), Color(0xFF170E08)))
                            },
                        )
                        .border(
                            1.dp,
                            if (active) Color(0xFFFCD34D) else Color(0xFF9F763D).copy(alpha = 0.7f),
                            RoundedCornerShape(10.dp),
                        )
                        .clickable(enabled = !disabled) { setBet(amount) }
                        .padding(horizontal = 11.dp, vertical = 8.dp),
                )
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color(0xFF150C07))
                    .border(1.dp, Color(0xFF9F763D).copy(alpha = 0.7f), RoundedCornerShape(10.dp))
                    .padding(horizontal = 8.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("🪙", fontSize = 10.sp)
                Spacer(Modifier.width(3.dp))
                BasicTextField(
                    value = betText,
                    onValueChange = { next ->
                        if (canAdjustStake) {
                            betText = next.filter { it.isDigit() }.take(7)
                        }
                    },
                    enabled = canAdjustStake,
                    singleLine = true,
                    textStyle = TextStyle(
                        color = Color(0xFFFDE68A),
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.End,
                    ),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.width(52.dp),
                )
            }
        }

        // VALIDATION MESSAGES
        if ((phase == LuckyPhase.BETTING || phase == LuckyPhase.SUSPENSE) && betTooHigh) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = tr(
                    "You only have $coins 🪙 — choose a lower stake.",
                    "Bạn chỉ có $coins 🪙 — hãy chọn mức cược thấp hơn.",
                ),
                color = Color(0xFFFB7185),
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
        }
        if ((phase == LuckyPhase.BETTING || phase == LuckyPhase.SUSPENSE) && !betTooHigh && betTooLow) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = tr(
                    "Stake must be a whole number of at least 1 🪙.",
                    "Tiền cược phải là số nguyên từ 1 🪙 trở lên.",
                ),
                color = Color(0xFFFB7185),
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
        }

        // BOTTOM 3 PILL BUTTONS
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            PillButton(
                text = "ALL-IN",
                enabled = canAdjustStake && coins >= TaiXiuEngine.MIN_BET,
                colors = listOf(Color(0xFF9333EA), Color(0xFF6B21A8), Color(0xFF3B0764)),
                textColor = Color.White,
                modifier = Modifier.weight(1f),
                onClick = { setBet(coins) },
            )

            val primaryEnabled = when (phase) {
                LuckyPhase.IDLE, LuckyPhase.RESULT -> canStart
                LuckyPhase.BETTING -> canBet && selectedSide != null
                else -> false
            }
            PillButton(
                text = when (phase) {
                    LuckyPhase.IDLE -> tr("ROLL DICE", "LẮC XÚC XẮC")
                    LuckyPhase.RESULT -> tr("NEW ROUND", "VÁN MỚI")
                    LuckyPhase.DROPPING, LuckyPhase.COVERING -> tr("ROLLING...", "ĐANG LẮC...")
                    LuckyPhase.SUSPENSE -> tr("WAIT ${countdown}s", "CHỜ ${countdown}s")
                    LuckyPhase.REVEALING -> tr("DRAG BOWL", "KÉO BÁT")
                    LuckyPhase.BETTING -> tr("PLACE BET", "ĐẶT CƯỢC")
                },
                enabled = primaryEnabled,
                colors = listOf(Color(0xFFFDE68A), Color(0xFFD97706), Color(0xFF78350F)),
                textColor = Color(0xFF451A03),
                modifier = Modifier.weight(1.15f),
                onClick = {
                    when (phase) {
                        LuckyPhase.IDLE, LuckyPhase.RESULT -> startRound()
                        LuckyPhase.BETTING -> selectedSide?.let { submitGuess(it) }
                        else -> Unit
                    }
                },
            )

            PillButton(
                text = if (phase == LuckyPhase.IDLE || phase == LuckyPhase.RESULT) {
                    tr("RESET", "ĐẶT LẠI")
                } else {
                    tr("CANCEL", "HỦY")
                },
                enabled = phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING ||
                    ((phase == LuckyPhase.IDLE || phase == LuckyPhase.RESULT) && sessionRounds > 0),
                colors = listOf(Color(0xFFBE123C), Color(0xFF881337), Color(0xFF4C0519)),
                textColor = Color(0xFFFFE4E6),
                modifier = Modifier.weight(1f),
                onClick = {
                    if (phase == LuckyPhase.SUSPENSE || phase == LuckyPhase.BETTING) {
                        selectedSide = null
                        betText = minOf(10, maxOf(TaiXiuEngine.MIN_BET, coins)).toString()
                    } else {
                        sessionRounds = 0
                        sessionWins = 0
                        sessionNet = 0
                    }
                },
            )
        }

        if (coins < TaiXiuEngine.MIN_BET && (phase == LuckyPhase.IDLE || phase == LuckyPhase.RESULT)) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = tr(
                    "Not enough coins. Finish tasks or open crates to earn more 🪙.",
                    "Bạn chưa đủ xu. Hoàn thành công việc hoặc mở rương để nhận thêm 🪙.",
                ),
                color = Color(0xFFFCD34D),
                fontSize = 10.sp,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            )
        }

        // INLINE DRAWERS (rules / stats / history)
        if (drawer != LuckyDrawer.NONE) {
            Spacer(Modifier.height(10.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xFF140B07))
                    .border(1.dp, Color(0xFFB68947).copy(alpha = 0.5f), RoundedCornerShape(16.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = when (drawer) {
                            LuckyDrawer.RULES -> tr("❓ Lucky Dice Rules", "❓ Luật chơi Xúc Xắc May Rủi")
                            LuckyDrawer.STATS -> tr("🏆 Session Statistics", "🏆 Thống Kê Phiên Chơi")
                            else -> tr("📜 Detailed Result History", "📜 Lịch Sử Kết Quả Chi Tiết")
                        },
                        color = Color(0xFFFCD34D),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = tr("Close", "Đóng"),
                        color = Color(0xFFE7CF9E),
                        fontSize = 10.sp,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .border(1.dp, Color(0xFFB68947).copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                            .clickable { drawer = LuckyDrawer.NONE }
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                when (drawer) {
                    LuckyDrawer.RULES -> Text(
                        text = tr(
                            "Tap Roll (or tap the dish): 3 red dice drop onto the dish and the golden bowl covers them for 15 seconds. After betting opens, pick TÀI (11–18) or XỈU (3–10), choose chips and press Place Bet. Your stake is taken from the wallet the moment you bet; a right guess credits ×2 the stake back (stake + winnings), a wrong guess keeps the stake.",
                            "Bấm “LẮC XÚC XẮC” (hoặc chạm vào đĩa tròn ở giữa): 3 viên xúc xắc đỏ đổ xuống đĩa, bát vàng úp đậy kín trong 15 giây. Sau khi mở cửa cược, chọn TÀI (11–18) hoặc XỈU (3–10), chọn chip xu và bấm ĐẶT CƯỢC. Vừa đặt cược là số xu cược bị trừ ngay khỏi ví; đoán đúng được cộng lại ×2 số cược (vốn + lãi), đoán sai mất số xu đã đặt.",
                        ),
                        color = Color(0xFFDFD0B4),
                        fontSize = 10.sp,
                        lineHeight = 15.sp,
                    )
                    LuckyDrawer.STATS -> Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        StatTile(tr("Rounds", "Số ván"), sessionRounds.toString(), Color.White, Modifier.weight(1f))
                        StatTile(tr("Wins", "Thắng"), sessionWins.toString(), Color(0xFF34D399), Modifier.weight(1f))
                        StatTile(
                            tr("Net", "Lãi ròng"),
                            if (sessionNet > 0) "+$sessionNet 🪙" else "$sessionNet 🪙",
                            if (sessionNet >= 0) Color(0xFFFCD34D) else Color(0xFFFB7185),
                            Modifier.weight(1f),
                        )
                    }
                    LuckyDrawer.HISTORY -> {
                        if (history.isEmpty()) {
                            Text(
                                text = tr("No finished rounds yet.", "Chưa có ván nào được ghi lại."),
                                color = Color(0xFFBFA780),
                                fontSize = 10.sp,
                            )
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = tr(
                                        "Tài: $taiCount (${if (history.isEmpty()) 0 else taiCount * 100 / history.size}%) · Xỉu: $xiuCount (${if (history.isEmpty()) 0 else xiuCount * 100 / history.size}%) · ${history.size} saved",
                                        "Tài: $taiCount (${if (history.isEmpty()) 0 else taiCount * 100 / history.size}%) · Xỉu: $xiuCount (${if (history.isEmpty()) 0 else xiuCount * 100 / history.size}%) · ${history.size} ván lưu",
                                    ),
                                    color = Color(0xFFBFA780),
                                    fontSize = 9.sp,
                                )
                                history.chunked(4).forEach { row ->
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        row.forEach { entry: TaiXiuHistoryEntry ->
                                            val isTai = entry.result == TaiXiuSide.TAI
                                            Text(
                                                text = "${if (isTai) "TÀI" else "XỈU"} · ${entry.sum}",
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = if (isTai) Color(0xFFFCD34D) else Color(0xFFBAE6FD),
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(999.dp))
                                                    .background(
                                                        if (isTai) Color(0xFF451A03).copy(alpha = 0.7f)
                                                        else Color(0xFF0F172A).copy(alpha = 0.8f),
                                                    )
                                                    .border(
                                                        1.dp,
                                                        if (isTai) Color(0xFFFBBF24).copy(alpha = 0.45f)
                                                        else Color(0xFF7DD3FC).copy(alpha = 0.45f),
                                                        RoundedCornerShape(999.dp),
                                                    )
                                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    LuckyDrawer.NONE -> Unit
                }
            }
        }

        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun MedallionButton(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(40.dp)
            .clip(CircleShape)
            .background(if (active) Color(0xFFF59E0B) else Color(0xFF1A100A))
            .border(2.dp, if (active) Color(0xFFFCD34D) else Color(0xFFD8B068).copy(alpha = 0.8f), CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = label, fontSize = 15.sp)
    }
}

@Composable
private fun SidePanel(
    side: TaiXiuSide,
    isVi: Boolean,
    selected: Boolean,
    phase: LuckyPhase,
    result: TaiXiuRound?,
    parsedBet: Int?,
    enabled: Boolean,
    canSubmit: Boolean,
    modifier: Modifier = Modifier,
    onSelect: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val isTai = side == TaiXiuSide.TAI
    val resultSide = result != null && result.result == side
    val active = selected || resultSide
    val panelBg = when {
        isTai && active -> listOf(Color(0xFF6E481A), Color(0xFF3B230D), Color(0xFF1F1208))
        !isTai && active -> listOf(Color(0xFF334155), Color(0xFF1E293B), Color(0xFF0F172A))
        else -> listOf(Color(0xFF3D2815), Color(0xFF22150C), Color(0xFF140B06))
    }
    val panelBorder = when {
        isTai && active -> Color(0xFFFCD34D)
        !isTai && active -> Color(0xFF7DD3FC)
        else -> Color(0xFF966A33).copy(alpha = 0.55f)
    }
    val titleBrush = when {
        isTai && active -> TAI_TEXT_ACTIVE
        isTai -> TAI_TEXT
        !isTai && active -> XIU_TEXT_ACTIVE
        else -> XIU_TEXT
    }

    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(Brush.verticalGradient(panelBg))
            .border(1.dp, panelBorder, RoundedCornerShape(16.dp))
            .clickable(enabled = enabled) { onSelect() }
            .padding(horizontal = 4.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = if (isTai) "TÀI" else "XỈU",
            style = TextStyle(brush = titleBrush),
            fontSize = 22.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 1.sp,
        )
        Spacer(Modifier.height(3.dp))
        Text(
            text = if (isTai) "11 – 18" else "3 – 10",
            fontSize = 8.5.sp,
            fontWeight = FontWeight.Bold,
            color = if (isTai) Color(0xFFFCD34D) else Color(0xFFBAE6FD),
            modifier = Modifier
                .clip(RoundedCornerShape(999.dp))
                .background(if (isTai) Color(0xFF1B0A0C) else Color(0xFF09121E))
                .border(
                    1.dp,
                    if (isTai) Color(0xFFFBBF24).copy(alpha = 0.35f) else Color(0xFF7DD3FC).copy(alpha = 0.35f),
                    RoundedCornerShape(999.dp),
                )
                .padding(horizontal = 6.dp, vertical = 2.dp),
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = "×2 ${tr("PAYOUT", "XU")}",
            fontFamily = FontFamily.Monospace,
            fontSize = 8.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (isTai) Color(0xFFF3D492) else Color(0xFFCBD5E1),
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(999.dp))
                .background(Color(0xFF120906))
                .border(1.dp, Color(0xFFA1783C).copy(alpha = 0.45f), RoundedCornerShape(999.dp))
                .padding(vertical = 2.dp),
        )
        Spacer(Modifier.height(5.dp))
        val outcomeText = if (phase == LuckyPhase.RESULT && result != null && result.side == side) {
            // The winning side is credited 2x the stake back into the wallet.
            if (result.won) "+${result.payout} 🪙" else "-${result.stake} 🪙"
        } else if (selected && parsedBet != null) {
            "$parsedBet 🪙"
        } else {
            "0 🪙"
        }
        val outcomeColor = when {
            phase == LuckyPhase.RESULT && result != null && result.side == side && result.won -> Color(0xFF34D399)
            phase == LuckyPhase.RESULT && result != null && result.side == side && !result.won -> Color(0xFFFDA4AF)
            selected -> if (isTai) Color(0xFFFDE68A) else Color(0xFFE0F2FE)
            else -> Color(0xFFCBB089)
        }
        val outcomeBg = when {
            phase == LuckyPhase.RESULT && result != null && result.side == side && result.won -> Color(0xFF022C22)
            phase == LuckyPhase.RESULT && result != null && result.side == side && !result.won -> Color(0xFF4C0519)
            selected -> if (isTai) Color(0xFF451A03) else Color(0xFF0C4A6E)
            else -> Color(0xFF1A0D08)
        }
        Text(
            text = outcomeText,
            fontFamily = FontFamily.Monospace,
            fontSize = 9.5.sp,
            fontWeight = FontWeight.Bold,
            color = outcomeColor,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(999.dp))
                .background(outcomeBg)
                .border(1.dp, panelBorder.copy(alpha = 0.7f), RoundedCornerShape(999.dp))
                .padding(vertical = 3.dp),
        )
        Spacer(Modifier.height(6.dp))
        val buttonText = when {
            canSubmit -> tr(if (isTai) "BET TÀI" else "BET XỈU", "ĐẶT CƯỢC")
            selected -> tr("PICKED ✓", "ĐÃ CHỌN ✓")
            else -> tr(if (isTai) "PICK TÀI" else "PICK XỈU", if (isTai) "CHỌN TÀI" else "CHỌN XỈU")
        }
        Text(
            text = buttonText,
            fontSize = 8.sp,
            fontWeight = FontWeight.ExtraBold,
            color = if (selected) {
                if (isTai) Color(0xFF451A03) else Color(0xFF082F49)
            } else {
                if (isTai) Color(0xFFF3D492) else Color(0xFFE2E8F0)
            },
            textAlign = TextAlign.Center,
            maxLines = 1,
            modifier = Modifier
                .then(if (!enabled) Modifier.graphicsLayer { alpha = 0.5f } else Modifier)
                .fillMaxWidth()
                .clip(RoundedCornerShape(999.dp))
                .background(
                    if (selected) {
                        Brush.verticalGradient(
                            if (isTai) listOf(Color(0xFFFCD34D), Color(0xFFD97706))
                            else listOf(Color(0xFFBAE6FD), Color(0xFF0EA5E9)),
                        )
                    } else {
                        Brush.verticalGradient(listOf(Color(0xFF2A190D), Color(0xFF2A190D)))
                    },
                )
                .border(
                    1.dp,
                    if (selected) {
                        if (isTai) Color(0xFFFDE68A) else Color(0xFFBAE6FD)
                    } else {
                        Color(0xFFA1783C).copy(alpha = 0.55f)
                    },
                    RoundedCornerShape(999.dp),
                )
                .padding(vertical = 5.dp, horizontal = 2.dp),
        )
    }
}

@Composable
private fun DieFace(value: Int, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val corner = CornerRadius(size.minDimension * 0.2f)
        val depth = size.minDimension * 0.09f
        // Extruded dark sides behind the top face give the die cube depth.
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFF7F1D1D), Color(0xFF450A0A)),
                start = Offset.Zero,
                end = Offset(size.width, size.height),
            ),
            topLeft = Offset(depth, depth),
            cornerRadius = corner,
        )
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color(0xFFEF4444), Color(0xFFB91C1C), Color(0xFF7F1D1D)),
                start = Offset.Zero,
                end = Offset(size.width - depth, size.height - depth),
            ),
            size = Size(size.width - depth, size.height - depth),
            cornerRadius = corner,
        )
        drawRoundRect(
            color = Color(0xFFFCA5A5).copy(alpha = 0.55f),
            size = Size(size.width - depth, size.height - depth),
            cornerRadius = corner,
            style = Stroke(width = size.minDimension * 0.04f),
        )
        // Top-left specular highlight
        drawRoundRect(
            brush = Brush.linearGradient(
                colors = listOf(Color.White.copy(alpha = 0.35f), Color.Transparent),
                start = Offset.Zero,
                end = Offset(size.width * 0.45f, size.height * 0.45f),
            ),
            size = Size(size.width - depth, size.height - depth),
            cornerRadius = corner,
        )
        val pips = LUCKY_PIPS[value] ?: emptySet()
        val faceSize = size.minDimension - depth
        val cell = faceSize / 3.6f
        val pad = (faceSize - cell * 3f) / 2f
        pips.forEach { idx ->
            val col = idx % 3
            val row = idx / 3
            drawCircle(
                color = Color(0xFFFEF2F2),
                radius = faceSize * 0.075f,
                center = Offset(
                    x = pad + cell * col + cell / 2f,
                    y = pad + cell * row + cell / 2f,
                ),
            )
        }
    }
}

@Composable
private fun BowlFace(modifier: Modifier = Modifier, highlighted: Boolean) {
    Canvas(modifier = modifier) {
        val radius = size.minDimension / 2f
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFF845B2F), Color(0xFF4E3219), Color(0xFF28170B), Color(0xFF130904)),
                center = Offset(size.width * 0.36f, size.height * 0.32f),
                radius = radius * 1.15f,
            ),
            radius = radius,
        )
        drawCircle(
            color = if (highlighted) Color(0xFFFCD34D) else Color(0xFFF2D492).copy(alpha = 0.85f),
            radius = radius,
            style = Stroke(width = size.minDimension * 0.045f),
        )
        drawCircle(
            color = Color(0xFFF5D58E).copy(alpha = 0.35f),
            radius = radius * 0.78f,
            style = Stroke(width = size.minDimension * 0.018f),
        )
        drawCircle(
            color = Color(0xFFF5D58E).copy(alpha = 0.2f),
            radius = radius * 0.58f,
            style = Stroke(width = size.minDimension * 0.015f),
        )
    }
}

@Composable
private fun PillButton(
    text: String,
    enabled: Boolean,
    colors: List<Color>,
    textColor: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .then(if (enabled) Modifier else Modifier.graphicsLayer { alpha = 0.42f })
            .clip(RoundedCornerShape(999.dp))
            .background(Brush.verticalGradient(colors))
            .border(1.dp, Color.White.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            fontSize = 11.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 0.6.sp,
            color = textColor,
            textAlign = TextAlign.Center,
            maxLines = 1,
        )
    }
}

@Composable
private fun StatTile(label: String, value: String, valueColor: Color, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0xFF1D110B))
            .border(1.dp, Color(0xFFB68947).copy(alpha = 0.3f), RoundedCornerShape(12.dp))
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text = label, fontSize = 9.sp, color = Color(0xFFBFA780))
        Text(
            text = value,
            fontFamily = FontFamily.Monospace,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = valueColor,
        )
    }
}
