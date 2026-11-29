package org.glucorag.shared

import kotlinx.serialization.Serializable

/** Model values only; no account, storage, or phone dependency. */
@Serializable
data class ForecastProfile(
    val age: Int,
    val gender: String,
    val bmi: Double,
    val diabetesType: String,
    val hypoQuantile: Double = 0.25,
    val hyperQuantile: Double = 0.75,
) {
    fun features(): Map<String, Any> = mapOf("gender" to gender, "age" to age, "bmi" to bmi, "diabetes_type" to diabetesType)

    fun valid(): Boolean = age in 1..120 && bmi.isFinite() && bmi in 8.0..80.0 &&
        gender in setOf("F", "M") && diabetesType in setOf("T1D", "T2D") &&
        hypoQuantile in setOf(0.02, 0.1, 0.25) && hyperQuantile in setOf(0.75, 0.9, 0.98)
}
