import java.net.URI

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.formpulse.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.formpulse.app"
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        // Phones only (drops the x86 emulator libraries, roughly halving the APK).
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    buildTypes {
        release {
            // Not minified: MediaPipe calls into Java through JNI, and R8 would strip it.
            isMinifyEnabled = false
            // Signed with the debug key so the APK installs directly (sideload preview).
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true }
    androidResources { noCompress += "task" }
    packaging { resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" } }
}

// The MediaPipe pose model (~9 MB) is downloaded at build time instead of living in git.
val poseModel = layout.projectDirectory.file("src/main/assets/pose_landmarker_full.task")
val downloadPoseModel by tasks.registering {
    outputs.file(poseModel)
    doLast {
        val f = poseModel.asFile
        if (!f.exists()) {
            f.parentFile.mkdirs()
            val url = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" +
                "pose_landmarker_full/float16/latest/pose_landmarker_full.task"
            URI(url).toURL().openStream().use { input -> f.outputStream().use { input.copyTo(it) } }
        }
    }
}
tasks.named("preBuild") { dependsOn(downloadPoseModel) }

dependencies {
    implementation(project(":engine"))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    implementation(libs.camera.core)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.mediapipe.tasks.vision)
    implementation(libs.kotlinx.serialization.json)
}
