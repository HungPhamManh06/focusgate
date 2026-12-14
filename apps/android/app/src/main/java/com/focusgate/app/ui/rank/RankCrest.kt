package com.focusgate.app.ui.rank

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import com.focusgate.app.R

/**
 * The LIFE RANK tier emblem.
 *
 * The ten transparent PNGs in `res/drawable-nodpi/rank_*.png` are the same files the web
 * dashboard serves from `apps/web/public/rank/`, so one tier looks the same on
 * every surface. The phone never decides a tier: the tier string arrives from
 * `GET /api/agent/rank` and only selects the picture here.
 */
@Composable
fun RankCrest(
    tier: String,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
) {
    Image(
        painter = painterResource(id = crestResource(tier)),
        contentDescription = contentDescription,
        modifier = modifier,
        contentScale = ContentScale.Fit,
    )
}

@DrawableRes
private fun crestResource(tier: String): Int = when (tier.trim().lowercase()) {
    "bronze" -> R.drawable.rank_bronze
    "silver" -> R.drawable.rank_silver
    "gold" -> R.drawable.rank_gold
    "platinum" -> R.drawable.rank_platinum
    "emerald" -> R.drawable.rank_emerald
    "diamond" -> R.drawable.rank_diamond
    "master" -> R.drawable.rank_master
    "grandmaster" -> R.drawable.rank_grandmaster
    "challenger" -> R.drawable.rank_challenger
    else -> R.drawable.rank_iron
}
