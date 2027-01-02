package com.focusgate.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val FocusGateCrimson = Color(0xFFB91C1C)
val FocusGateCrimsonLight = Color(0xFFF87171)
val FocusGateEmerald = Color(0xFF0D7A58)
val FocusGateEmeraldLight = Color(0xFF34D399)
val FocusGateGold = Color(0xFFD97706)
val FocusGateEspresso = Color(0xFF181113)

// Keep generous line heights for Vietnamese diacritics.
val FocusGateTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 48.sp,
        lineHeight = 58.sp,
        letterSpacing = (-0.5).sp,
    ),
    displayMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 40.sp,
        lineHeight = 50.sp,
        letterSpacing = (-0.25).sp,
    ),
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 34.sp,
        lineHeight = 44.sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 32.sp,
        lineHeight = 40.sp,
        letterSpacing = (-0.9).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 28.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.6).sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 32.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 28.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 24.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 26.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 22.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 18.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 13.sp,
        lineHeight = 18.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 18.sp,
    ),
)

val FocusGateShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

private val Pearl = lightColorScheme(
    primary = Color(0xFF19191B), onPrimary = Color.White,
    primaryContainer = Color(0xFFE6E6ED), onPrimaryContainer = Color(0xFF18181B),
    secondary = Color(0xFF1257B7), onSecondary = Color.White,
    secondaryContainer = Color(0xFFDFECFF), onSecondaryContainer = Color(0xFF133F79),
    tertiary = Color(0xFF066553), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFD6F5EB), onTertiaryContainer = Color(0xFF005345),
    background = Color(0xFFF4F4F7), onBackground = Color(0xFF17171A),
    surface = Color(0xFFFAFAFC), onSurface = Color(0xFF17171A),
    surfaceVariant = Color(0xFFE8E8ED), onSurfaceVariant = Color(0xFF53535B),
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color.White,
    surfaceContainer = Color(0xFFF7F7FA), surfaceContainerHigh = Color(0xFFF0F0F5),
    surfaceContainerHighest = Color(0xFFE7E7ED), surfaceTint = Color(0xFF676774),
    outline = Color(0xFF787880), outlineVariant = Color(0xFFD6D6DD),
)

private val Graphite = darkColorScheme(
    primary = Color(0xFFF7F7F9), onPrimary = Color(0xFF121215),
    primaryContainer = Color(0xFF34343B), onPrimaryContainer = Color(0xFFF8F8FA),
    secondary = Color(0xFF94C6FF), onSecondary = Color(0xFF09254C),
    secondaryContainer = Color(0xFF1C3653), onSecondaryContainer = Color(0xFFD1E7FF),
    tertiary = Color(0xFF94F2D8), onTertiary = Color(0xFF00382D),
    tertiaryContainer = Color(0xFF103C35), onTertiaryContainer = Color(0xFFBCFBE8),
    background = Color(0xFF101013), onBackground = Color(0xFFF9F9FC),
    surface = Color(0xFF1B1B1F), onSurface = Color(0xFFF9F9FC),
    surfaceVariant = Color(0xFF35353C), onSurfaceVariant = Color(0xFFC3C3CD),
    surfaceContainerLowest = Color(0xFF111114), surfaceContainerLow = Color(0xFF1D1D21),
    surfaceContainer = Color(0xFF232327), surfaceContainerHigh = Color(0xFF2B2B31),
    surfaceContainerHighest = Color(0xFF36363E), surfaceTint = Color(0xFFB6B6BF),
    outline = Color(0xFF90909B), outlineVariant = Color(0xFF43434C),
)

private val CrimsonLightColors = lightColorScheme(
    primary = FocusGateCrimson,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFDEAEA),
    onPrimaryContainer = Color(0xFF5C0E0E),
    secondary = FocusGateEmerald,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE2F3EC),
    onSecondaryContainer = Color(0xFF06422F),
    tertiary = FocusGateGold,
    // Gold is too bright for white text; use a deep amber ink for AA contrast.
    onTertiary = Color(0xFF2B1200),
    background = Color(0xFFF7F3F3),
    onBackground = Color(0xFF181213),
    surface = Color.White,
    onSurface = Color(0xFF181213),
    surfaceVariant = Color(0xFFF1E9E9),
    onSurfaceVariant = Color(0xFF625355),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFFAF6F6),
    surfaceContainer = Color(0xFFF3ECEC),
    surfaceContainerHigh = Color(0xFFEEE5E5),
    surfaceContainerHighest = Color(0xFFEBE1E1),
    outline = Color(0xFFE8DEDE),
)

private val EspressoDarkColors = darkColorScheme(
    primary = Color(0xFF86EFAC),
    onPrimary = Color(0xFF062011),
    primaryContainer = Color(0xFF132A1C),
    onPrimaryContainer = Color(0xFFD9F9E6),
    secondary = Color(0xFF4ADE80),
    onSecondary = Color(0xFF052916),
    secondaryContainer = Color(0xFF102A1B),
    onSecondaryContainer = Color(0xFFBBF7D0),
    tertiary = Color(0xFFE2B857),
    background = Color(0xFF060A07),
    onBackground = Color(0xFFF1FAF3),
    surface = Color(0xFF0C140E),
    onSurface = Color(0xFFF1FAF3),
    surfaceVariant = Color(0xFF142218),
    onSurfaceVariant = Color(0xFF9AB8A1),
    surfaceContainerLowest = Color(0xFF040705),
    surfaceContainerLow = Color(0xFF0B120D),
    surfaceContainer = Color(0xFF111C14),
    surfaceContainerHigh = Color(0xFF17261B),
    surfaceContainerHighest = Color(0xFF1D3022),
    outline = Color(0xFF213829),
)

private val KyotoMatchaColors = lightColorScheme(
    primary = Color(0xFF3F6A49),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE1EFE4),
    onPrimaryContainer = Color(0xFF1B3A23),
    secondary = Color(0xFF2F6F4E),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFDDF0E5),
    onSecondaryContainer = Color(0xFF0F3B26),
    tertiary = Color(0xFFB07524),
    // Warm ochre needs dark ink for AA text contrast.
    onTertiary = Color(0xFF2B1400),
    background = Color(0xFFF4F3EC),
    onBackground = Color(0xFF1C241D),
    surface = Color(0xFFFAF9F4),
    onSurface = Color(0xFF1C241D),
    surfaceVariant = Color(0xFFEBECE2),
    onSurfaceVariant = Color(0xFF58665A),
    surfaceContainerLowest = Color(0xFFFCFBF7),
    surfaceContainerLow = Color(0xFFF5F4ED),
    surfaceContainer = Color(0xFFEFEEE5),
    surfaceContainerHigh = Color(0xFFE9E9DF),
    surfaceContainerHighest = Color(0xFFE4E6DA),
    outline = Color(0xFFDCE0D5),
)

private val NordicSlateColors = darkColorScheme(
    primary = Color(0xFF60A5FA),
    onPrimary = Color(0xFF0B1628),
    primaryContainer = Color(0xFF1E3252),
    onPrimaryContainer = Color(0xFFDBEAFE),
    secondary = Color(0xFF34D399),
    onSecondary = Color(0xFF05291E),
    secondaryContainer = Color(0xFF0F2D24),
    onSecondaryContainer = Color(0xFFA7F3D0),
    tertiary = Color(0xFFFBBF24),
    background = Color(0xFF0B1120),
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF11192C),
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF1A2540),
    onSurfaceVariant = Color(0xFF94A3B8),
    surfaceContainerLowest = Color(0xFF080D19),
    surfaceContainerLow = Color(0xFF10182A),
    surfaceContainer = Color(0xFF162036),
    surfaceContainerHigh = Color(0xFF1C2843),
    surfaceContainerHighest = Color(0xFF223050),
    outline = Color(0xFF273452),
)

private val ObsidianOledColors = darkColorScheme(
    primary = Color(0xFFF43F5E),
    // Rose #F43F5E with white text is ~3.7:1; dark ink reaches ~5.0:1.
    onPrimary = Color(0xFF2B0707),
    primaryContainer = Color(0xFF2E0D15),
    onPrimaryContainer = Color(0xFFFFE4E6),
    secondary = Color(0xFF34D399),
    onSecondary = Color(0xFF04261B),
    secondaryContainer = Color(0xFF0B241C),
    onSecondaryContainer = Color(0xFFA7F3D0),
    tertiary = Color(0xFFF59E0B),
    background = Color(0xFF050508),
    onBackground = Color(0xFFF4F4F6),
    surface = Color(0xFF0E0E12),
    onSurface = Color(0xFFF4F4F6),
    surfaceVariant = Color(0xFF17171D),
    onSurfaceVariant = Color(0xFFA1A1AA),
    surfaceContainerLowest = Color(0xFF000000),
    surfaceContainerLow = Color(0xFF0A0A0E),
    surfaceContainer = Color(0xFF111116),
    surfaceContainerHigh = Color(0xFF18181F),
    surfaceContainerHighest = Color(0xFF1F1F28),
    outline = Color(0xFF27272F),
)

private val WellnessGlassColors = darkColorScheme(
    primary = Color(0xFFFACC15),
    onPrimary = Color(0xFF1E293B),
    primaryContainer = Color(0xFF28488E),
    onPrimaryContainer = Color(0xFFFEF9C3),
    secondary = Color(0xFF6CA8E8),
    onSecondary = Color(0xFF0A1D42),
    secondaryContainer = Color(0xFF1D438A),
    onSecondaryContainer = Color(0xFFE0F2FE),
    tertiary = Color(0xFFE6D6A8),
    background = Color(0xFF133C8A),
    onBackground = Color(0xFFFFFFFF),
    surface = Color(0xFF1A469B),
    onSurface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFF2452A8),
    onSurfaceVariant = Color(0xFFDCE8FF),
    surfaceContainerLowest = Color(0xFF0E2F6E),
    surfaceContainerLow = Color(0xFF163F8F),
    surfaceContainer = Color(0xFF1C489E),
    surfaceContainerHigh = Color(0xFF2250AB),
    surfaceContainerHighest = Color(0xFF2B5AB5),
    outline = Color(0xFF5A82CC),
)

private val VelvetShieldColors = darkColorScheme(
    primary = Color(0xFF7B7CFF),
    onPrimary = Color(0xFF0B0C20),
    primaryContainer = Color(0xFF1C1E45),
    onPrimaryContainer = Color(0xFFE0E1FF),
    secondary = Color(0xFFFFF282),
    onSecondary = Color(0xFF1A1806),
    secondaryContainer = Color(0xFF2A2945),
    onSecondaryContainer = Color(0xFFFFF8C2),
    tertiary = Color(0xFFFFF282),
    background = Color(0xFF07071A),
    onBackground = Color(0xFFFFFFFF),
    surface = Color(0xFF0F1026),
    onSurface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFF191B3A),
    onSurfaceVariant = Color(0xFF9EA4C8),
    surfaceContainerLowest = Color(0xFF040410),
    surfaceContainerLow = Color(0xFF0C0D20),
    surfaceContainer = Color(0xFF12132D),
    surfaceContainerHigh = Color(0xFF181A38),
    surfaceContainerHighest = Color(0xFF202247),
    outline = Color(0xFF2D3161),
)

private val SmartHomeVisionColors = darkColorScheme(
    primary = Color(0xFF2DD4BF),
    onPrimary = Color(0xFF07211E),
    primaryContainer = Color(0xB8183A36),
    onPrimaryContainer = Color(0xFFCCFBF1),
    secondary = Color(0xFFA3E635),
    onSecondary = Color(0xFF1A2805),
    secondaryContainer = Color(0xB826331B),
    onSecondaryContainer = Color(0xFFECFCCB),
    tertiary = Color(0xFFAA88FF),
    background = Color.Transparent,
    onBackground = Color(0xFFFAFAF9),
    surface = Color(0x9C181A20),
    onSurface = Color(0xFFFAFAF9),
    surfaceVariant = Color(0xAD24262E),
    onSurfaceVariant = Color(0xFFD6D3D1),
    surfaceContainerLowest = Color(0x8A101216),
    surfaceContainerLow = Color(0x9E17191F),
    surfaceContainer = Color(0xAD1E2027),
    surfaceContainerHigh = Color(0xB824262E),
    surfaceContainerHighest = Color(0xC42C2E38),
    outline = Color(0x3DFFFFFF),
)

@Composable
fun FocusGateTheme(
    preset: String = "auto",
    content: @Composable () -> Unit,
) {
    val scheme = when (preset) {
        "crimson" -> CrimsonLightColors
        "espresso" -> EspressoDarkColors
        "obsidian" -> ObsidianOledColors
        "matcha" -> KyotoMatchaColors
        "nordic" -> NordicSlateColors
        "wellness" -> WellnessGlassColors
        "velvet" -> VelvetShieldColors
        "smarthome" -> SmartHomeVisionColors
        else -> if (isSystemInDarkTheme()) Graphite else Pearl
    }
    MaterialTheme(
        colorScheme = scheme,
        typography = FocusGateTypography,
        shapes = FocusGateShapes,
        content = content,
    )
}
