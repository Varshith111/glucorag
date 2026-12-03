package org.glucorag.wear.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import androidx.wear.compose.material3.*
import kotlinx.coroutines.launch
import org.glucorag.inference.Sensitivity
import org.glucorag.shared.ForecastProfile
import org.glucorag.shared.GlucoseUnit
import org.glucorag.wear.data.*
import org.glucorag.wear.forecast.WatchNotifications

@Composable
fun WatchSettingsScreen(state: WatchRuntime, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var age by rememberSaveable { mutableStateOf(state.profile?.age?.toString() ?: "") }
    var bmi by rememberSaveable { mutableStateOf(state.profile?.bmi?.toString() ?: "") }
    var gender by rememberSaveable { mutableStateOf(state.profile?.gender ?: "F") }
    var diabetes by rememberSaveable { mutableStateOf(state.profile?.diabetesType ?: "T1D") }
    var unit by remember { mutableStateOf(state.unit) }
    var sensitivity by remember { mutableStateOf(Sensitivity.of(state.profile?.hypoQuantile ?: 0.25, state.profile?.hyperQuantile ?: 0.75) ?: Sensitivity.STANDARD) }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var permissionGranted by remember { mutableStateOf(WatchNotifications.permitted(context)) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permissionGranted = WatchNotifications.permitted(context) }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) permissionGranted = WatchNotifications.permitted(context)
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    fun action(block: suspend () -> Unit) {
        scope.launch {
            busy = true
            try { block() } catch (_: Exception) { message = "Could not save. Try again." } finally { busy = false }
        }
    }
    BackHandler(onBack = onBack)
    val list = rememberScalingLazyListState()
    ScreenScaffold(scrollState = list) { padding ->
        ScalingLazyColumn(modifier = Modifier.fillMaxWidth(), state = list, contentPadding = padding,
            horizontalAlignment = Alignment.CenterHorizontally,
            rotaryScrollableBehavior = RotaryScrollableDefaults.behavior(list)) {
            item { Text("Watch settings", style = MaterialTheme.typography.titleMedium) }
            item { Text("No sensor connected. Simulation is made-up glucose, not a measurement.", textAlign = TextAlign.Center) }
            item { NumberEntry("Age (years)", age, false) { age = it } }
            item { NumberEntry("BMI (kg/m²)", bmi, true) { bmi = it } }
            item { Button(onClick = { gender = if (gender == "F") "M" else "F" }, modifier = Modifier.fillMaxWidth()) { Text("Model sex: ${if (gender == "F") "Female" else "Male"}") } }
            item { Button(onClick = { diabetes = if (diabetes == "T1D") "T2D" else "T1D" }, modifier = Modifier.fillMaxWidth()) { Text("Diabetes: ${if (diabetes == "T1D") "Type 1" else "Type 2"}") } }
            item { Button(onClick = { unit = if (unit == GlucoseUnit.MG_DL) GlucoseUnit.MMOL_L else GlucoseUnit.MG_DL }, modifier = Modifier.fillMaxWidth()) { Text("Units: ${unit.label}") } }
            item { Button(onClick = { sensitivity = Sensitivity.entries[(sensitivity.ordinal + 1) % Sensitivity.entries.size] }, modifier = Modifier.fillMaxWidth()) { Text("Alerts: ${sensitivity.key.replace('_', ' ')}") } }
            item {
                Button(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
                    val profile = ForecastProfile(age.toIntOrNull() ?: 0, gender, bmi.toDoubleOrNull() ?: 0.0, diabetes, sensitivity.hypoQuantile, sensitivity.hyperQuantile)
                    if (!profile.valid()) message = "Enter age 1–120 and BMI 8–80." else action {
                        ComputeCoordinator.configure(context, profile, unit)
                        message = "Profile saved on this watch"
                    }
                }) { Text("Save profile") }
            }
            message?.let { text -> item { Text(text, textAlign = TextAlign.Center) } }
            item { Text("Source: ${if (state.source == WatchSource.SIMULATION) "Simulation" else "Phone-fed (phone-dependent)"}", textAlign = TextAlign.Center) }
            item {
                Button(enabled = !busy && state.profile != null && !state.running, modifier = Modifier.fillMaxWidth(),
                    onClick = { action { ComputeCoordinator.start(context) } }) { Text("Start simulation") }
            }
            if (state.source == WatchSource.SIMULATION && state.running) item {
                Button(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = { action { ComputeCoordinator.stop(context) } }) { Text("Stop simulation") }
            }
            item { Button(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = { action { ComputeCoordinator.companion(context) } }) { Text("Use phone-fed source") } }
            item { Text("Phone-fed shows the phone's personal snapshot. Compute switching below changes only simulation, never a CGM connection.", textAlign = TextAlign.Center) }
            if (state.source == WatchSource.SIMULATION) {
                item { Text("Computing on: ${state.activeMode.name.lowercase()}", textAlign = TextAlign.Center) }
                state.message?.let { text -> item { Text(text, textAlign = TextAlign.Center) } }
                item { Button(enabled = !busy && state.running, modifier = Modifier.fillMaxWidth(), onClick = { action { ComputeCoordinator.watch(context) } }) { Text("Compute on Watch") } }
                item { Button(enabled = !busy && state.running, modifier = Modifier.fillMaxWidth(), onClick = { action { ComputeCoordinator.phone(context) } }) { Text("Compute on Phone") } }
            }
            item { Text(if (permissionGranted) "Watch notifications allowed" else "Watch notifications blocked. Forecasts still work.", textAlign = TextAlign.Center) }
            item {
                Button(modifier = Modifier.fillMaxWidth(), onClick = {
                    if (Build.VERSION.SDK_INT >= 33 && !permissionGranted) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                }) { Text("Allow notifications") }
            }
            item { Button(modifier = Modifier.fillMaxWidth(), onClick = {
                context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
            }) { Text("Notification settings") } }
            item { Text("Simulation alerts stay on this watch in both compute modes. Independent phone and CGM alarms still apply.", textAlign = TextAlign.Center) }
            item { Text(RESEARCH_NOTICE, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center) }
            item { Button(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("Back to forecast") } }
        }
    }
}

@Composable
private fun NumberEntry(label: String, value: String, decimal: Boolean, onChange: (String) -> Unit) {
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        BasicTextField(value = value, onValueChange = onChange, singleLine = true,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = Colors.Ink), cursorBrush = SolidColor(Colors.Ink),
            keyboardOptions = KeyboardOptions(keyboardType = if (decimal) KeyboardType.Decimal else KeyboardType.Number),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).border(1.dp, Colors.Ink2).padding(12.dp)
                .semantics { contentDescription = label })
    }
}
