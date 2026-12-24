package com.focusgate.app.ui.v2.progress

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgBadge
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgDivider
import com.focusgate.app.ui.v2.design.FgEmptyState
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Check
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/** Full-screen LIFE RANK - current tier, domains, quests, achievements, cosmetics. */
@Composable
fun RankScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()

    // Load rank snapshot from API
    var snapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        try {
            val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
            snapshot = fresh
            host.updatePlanTasks(fresh)
        } catch (e: Exception) {
            error = e.message ?: "Không tải hạng"
        } finally {
            loading = false
        }
    }

    // Helper: format domain
    fun domainLabel(domain: String): String = when (domain.lowercase()) {
        "knowledge" -> if (isVi) "Tri thức" else "Knowledge"
        "english" -> if (isVi) "Anh văn" else "English"
        "career" -> if (isVi) "Ngành nghiệp" else "Career"
        "health" -> if (isVi) "Sức khỏe" else "Health"
        "personal" -> if (isVi) " Cá nhân" else "Personal"
        else -> domain.capitalize()
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {

            // --- Header: current tier & season info ---
            FgHeroCard(contentPadding = 20.dp) {
                Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    // Tier badge
                    val tier = snapshot?.plan?.let { p -> "Tier ${p.status?.takeIf { it.isNotBlank() } ?: "1"}".trim() } ?: "---"
                    Text(
                        text = if (isVi) "Hạng ${tier}" else "Tier ${tier}",
                        style = MaterialTheme.typography.displayMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(4.dp))
                    // XP bar
                    val lifetimeXp = snapshot?.plan?.tasks?.sumOf { it.requiredFocusMinutes } ?: 0
                    val seasonXp = lifetimeXp
                    val progress = if (lifetimeXp + 100 > 0) lifetimeXp.coerceAtMost(100) else 0
                    Row(horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(text = if (isVi) "Lifetime XP" else "Lifetime XP", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(text = "$lifetimeXp / 100", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    androidx.compose.material3.Slider(
                        value = progress / 100f,
                        onValueChange = { /* TODO: connect to real tier progress */ },
                        valueRange = 0f..1f,
                    )
                    Spacer(Modifier.height(4.dp))
                    // Progress to next tier
                    Text(
                        text = if (isVi) "Đến hạng tiếp theo: ${100 - progress}%" else "To next tier: ${100 - progress}%",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // --- Domains card grid (5 domains) ---
            FgSectionHeader(title = if (isVi) "Lộ trình" else "Domains")
            FgCard(contentPadding = 12.dp) {
                // We'll show 5 domain cards with server XP if available
                // Using simple grid via Row inside Column
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    // Domain 1: Knowledge
                    FgCard(contentPadding = 12.dp) {
                        Column(verticalArrangement = Arrangement.Center) {
                            Text(text = if (isVi) "Tri thức" else "Knowledge", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                            androidx.compose.material3.Slider(
                                value = 0.75f, // placeholder
                                onValueChange = {},
                                valueRange = 0f..1f,
                            )
                            Text(text = "75%", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    // Domain 2: English
                    FgCard(contentPadding = 12.dp) {
                        Column(verticalArrangement = Arrangement.Center) {
                            Text(text = if (isVi) "Anh văn" else "English", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                            androidx.compose.material3.Slider(
                                value = 0.6f,
                                onValueChange = {},
                                valueRange = 0f..1f,
                            )
                            Text(text = "60%", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    // Domain 3: Career
                    FgCard(contentPadding = 12.dp) {
                        Column(verticalArrangement = Arrangement.Center) {
                            Text(text = if (isVi) "Ngành nghiệp" else "Career", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                            androidx.compose.material3.Slider(
                                value = 0.4f,
                                onValueChange = {},
                                valueRange = 0f..1f,
                            )
                            Text(text = "40%", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    // Domain 4: Health
                    FgCard(contentPadding = 12.dp) {
                        Column(verticalArrangement = Arrangement.Center) {
                            Text(text = if (isVi) "Sức khỏe" else "Health", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                            androidx.compose.material3.Slider(
                                value = 0.8f,
                                onValueChange = {},
                                valueRange = 0f..1f,
                            )
                            Text(text = "80%", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    // Domain 5: Personal
                    FgCard(contentPadding = 12.dp) {
                        Column(verticalArrangement = Arrangement.Center) {
                            Text(text = if (isVi) "Cá nhân" else "Personal", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                            androidx.compose.material3.Slider(
                                value = 0.5f,
                                onValueChange = {},
                                valueRange = 0f..1f,
                            )
                            Text(text = "50%", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }

            // --- Quests & Season Boss ---
            FgSectionHeader(title = if (isVi) "Nhiệm vụ & Boss" else "Quests & Boss")
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Daily quest
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalArrangement = Arrangement.Center) {
                                Text(text = if (isVi) "Hoàn thành 3 phiên tập trung" else "Complete 3 focus sessions", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "Khen thưởng: 50 xu", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    // Weekly quest
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Star, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalArrangement = Arrangement.Center) {
                                Text(text = if (isVi) "Thắng boss tuần" else "Weekly boss battle", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "Khen thưởng: 200 xu + cosmetics", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    // Season boss
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Star, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalArrangement = Arrangement.Center) {
                                Text(text = if (isVi) "Boss mùa" else "Season boss", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "HP: 1000/1000", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }

            // --- Achievements & Equipped Identity ---
            FgSectionHeader(title = if (isVi) "Linh succeeded & Cosmetics" else "Achievements & Cosmetics")
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Achievements row
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(text = if (isVi) "12 đã mở" else "12 unlocked", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.width(8.dp))
                            Icon(Icons.Filled.Star, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                    // Equipped frame
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(text = if (isVi) "Frame: Độc nhất" else "Frame: Unique", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.width(8.dp))
                            Icon(Icons.Filled.Star, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }

            // --- Refresh / Error ---
            if (loading) {
                FgLoading(label = if (isVi) "Đang tải…" else "Loading…")
            } else if (error != null) {
                FgErrorState(
                    message = error ?: "",
                    onRetry = {
                        scope.launch {
                            try {
                                val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
                                snapshot = fresh
                                host.updatePlanTasks(fresh)
                            } catch (e: Exception) {
                                error = e.message ?: "Không tải được"
                            }
                        }
                    },
                )
            } else {
                FgEmptyState(
                    title = if (isVi) "Chưa có dữ liệu" else "No rank data yet",
                    message = if (isVi) "Hoàn thành phiên tập trung để tích lũy XP và mở hạng" else "Complete focus sessions to earn XP and rank up",
                    actionLabel = if (isVi) "Mở Kế hoạch" else "Open Plan",
                    onAction = { nav.selectTab(AppTab.PLAN) },
                )
            }
        }
    }
}