/**
 * Patches apps/mobile/android after `expo prebuild` for pnpm monorepo + local Gradle builds.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildGradle = path.join(root, "android", "app", "build.gradle");

if (!fs.existsSync(buildGradle)) {
  console.error(
    "android/app/build.gradle not found — run: pnpm exec expo prebuild --platform android",
  );
  process.exit(1);
}

let contents = fs.readFileSync(buildGradle, "utf8");

const projectRootBlock = "def projectRoot = projectDir.parentFile.parentFile.absolutePath";

if (!contents.includes(projectRootBlock)) {
  if (contents.includes("def projectRoot = ")) {
    contents = contents.replace(/def projectRoot = .+\n/, `${projectRootBlock}\n`);
  } else {
    contents = contents.replace(
      'apply plugin: "com.facebook.react"\n',
      `apply plugin: "com.facebook.react"\n\n${projectRootBlock}\n`,
    );
  }
}

// Idempotent: ensure monorepo root + entry file + embedded JS for all variants.
if (!contents.includes('entryFile = new File(projectRoot, "index.js")')) {
  contents = contents.replace(
    /react \{\s*\n/,
    `react {
    root = file(projectRoot)
    entryFile = new File(projectRoot, "index.js")
    debuggableVariants = []
`,
  );
} else {
  contents = contents.replace(
    /(\s*\/\/ Embed JS in debug APKs[^\n]*\n\s*debuggableVariants = \[\]\n)+/g,
    "    // Embed JS in all variants so APKs work without Metro.\n    debuggableVariants = []\n",
  );
}

const envHook = `
// --- PropNinja monorepo: Expo bundle env for local Gradle builds ---
def expoApiUrl = findProperty("EXPO_PUBLIC_API_URL")
if (!expoApiUrl) {
    throw new GradleException("EXPO_PUBLIC_API_URL must be set explicitly. Refusing to embed the production API.")
}
tasks.withType(Exec).configureEach { task ->
    if (task.name.contains("createBundle")) {
        task.workingDir = file(projectRoot)
        task.environment("EXPO_NO_METRO_WORKSPACE_ROOT", "1")
        task.environment("NODE_ENV", "production")
        task.environment("EXPO_PUBLIC_API_URL", expoApiUrl)
        task.environment("NODE_OPTIONS", "--max-old-space-size=8192")
    }
}
`;

contents = contents.replace(/\n\/\/ --- PropNinja monorepo:[\s\S]*?(?=\n$)/, "");
if (!contents.includes("PropNinja monorepo")) {
  contents = `${contents.trimEnd()}\n${envHook}\n`;
}

if (!contents.includes("androidx.work:work-runtime-ktx")) {
  contents = contents.replace(
    /dependencies \{\s*\n/,
    `dependencies {
    implementation("androidx.work:work-runtime-ktx:2.9.1")
`,
  );
}

fs.writeFileSync(buildGradle, contents);

// Keep Android versionCode/versionName in sync with app.config.ts.
// Expo prebuild defaults versionCode to 1 — installing over an older APK then fails with
// "App not installed" on many phones because versionCode did not increase.
const appConfigPath = path.join(root, "app.config.ts");
const appConfigSrc = fs.readFileSync(appConfigPath, "utf8");
const versionNameMatch = appConfigSrc.match(/^\s*version:\s*"(\d+\.\d+\.\d+)"/m);
const versionCodeMatch = appConfigSrc.match(/^\s*versionCode:\s*(\d+)/m);
if (versionNameMatch && versionCodeMatch) {
  const versionName = versionNameMatch[1];
  const requestedCode = process.env.PROPNINJA_ANDROID_VERSION_CODE?.trim();
  const versionCode =
    requestedCode && /^\d+$/.test(requestedCode) ? requestedCode : versionCodeMatch[1];
  let gradle = fs.readFileSync(buildGradle, "utf8");
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
  // v1+v2 signing: some OEM installers reject v2-only APKs.
  if (!gradle.includes("enableV1Signing")) {
    gradle = gradle.replace(
      /signingConfigs \{\s*\n\s*debug \{/,
      `signingConfigs {
        debug {
            enableV1Signing true
            enableV2Signing true`,
    );
  }
  fs.writeFileSync(buildGradle, gradle);
  console.log(`Synced Android versionName=${versionName} versionCode=${versionCode}`);
}

const gradleProps = path.join(root, "android", "gradle.properties");
let props = fs.readFileSync(gradleProps, "utf8");

const required = {
  EXPO_NO_METRO_WORKSPACE_ROOT: "1",
  // Local QA debug builds need x86_64. assembleRelease passes arm64-v8a over this.
  reactNativeArchitectures: "arm64-v8a,x86_64",
};

for (const [key, value] of Object.entries(required)) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  props = pattern.test(props) ? props.replace(pattern, line) : `${props.trimEnd()}\n${line}\n`;
}

if (!props.includes("org.gradle.parallel=false")) {
  props = props.replace(/# org.gradle.parallel=true/, "org.gradle.parallel=false");
}

if (!props.includes("org.gradle.jvmargs=-Xmx4096m")) {
  props = props.replace(
    /org.gradle.jvmargs=.+/,
    "org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=512m -XX:+HeapDumpOnOutOfMemoryError",
  );
}

fs.writeFileSync(gradleProps, props);

let appGradle = fs.readFileSync(buildGradle, "utf8");
if (!appGradle.includes("requestedAbis")) {
  appGradle = appGradle.replace(
    `        ndk {
            abiFilters "arm64-v8a"
        }`,
    `        ndk {
            def requestedAbis = (findProperty("reactNativeArchitectures") ?: "arm64-v8a").toString()
            abiFilters(*requestedAbis.split(","))
        }`,
  );
}
if (!appGradle.includes("keyPassword 'android'\n        }\n        release {")) {
  appGradle = appGradle.replace(
    `            keyPassword 'android'
        }
    }`,
    `            keyPassword 'android'
        }
        release {
        }
    }`,
  );
}
if (!appGradle.includes("PROPNINJA_CRM_KEYSTORE")) {
  appGradle = appGradle.replace(
    `        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`,
    `        release {
            def crmKeystore = System.getenv("PROPNINJA_CRM_KEYSTORE")
            def crmAlias = System.getenv("PROPNINJA_CRM_KEY_ALIAS")
            def crmPasswordFile = System.getenv("PROPNINJA_CRM_KEYSTORE_PASSWORD_FILE")
            if (crmKeystore && crmAlias && crmPasswordFile) {
                def store = file(crmKeystore)
                def passwordSource = file(crmPasswordFile)
                if (!store.isFile() || !passwordSource.isFile()) {
                    throw new GradleException("CRM release signing files are missing. Refusing the debug keystore.")
                }
                signingConfigs.release.storeFile = store
                def secret = passwordSource.getText("UTF-8").trim()
                signingConfigs.release.storePassword = secret
                signingConfigs.release.keyAlias = crmAlias
                signingConfigs.release.keyPassword = secret
                signingConfigs.release.enableV1Signing = true
                signingConfigs.release.enableV2Signing = true
                signingConfig signingConfigs.release
            }
            debuggable false`,
  );
}
if (!appGradle.includes("packageRelease")) {
  appGradle += `
tasks.configureEach { task ->
    if (task.name == "packageRelease" || task.name == "assembleRelease") {
        task.doFirst {
            def keystore = System.getenv("PROPNINJA_CRM_KEYSTORE")
            def alias = System.getenv("PROPNINJA_CRM_KEY_ALIAS")
            def passwordFile = System.getenv("PROPNINJA_CRM_KEYSTORE_PASSWORD_FILE")
            if (!keystore || !alias || !passwordFile) {
                throw new GradleException("Release signing requires PROPNINJA_CRM_KEYSTORE, PROPNINJA_CRM_KEY_ALIAS, and PROPNINJA_CRM_KEYSTORE_PASSWORD_FILE. Debug signing is not used for release.")
            }
        }
    }
}
`;
}
if (!appGradle.includes("propninjaApiUrl")) {
  appGradle += `
tasks.matching { it.name.startsWith("createBundle") }.configureEach { task ->
    task.inputs.property("propninjaApiUrl", System.getenv("EXPO_PUBLIC_API_URL") ?: "")
    task.inputs.property("propninjaChannel", System.getenv("PROPNINJA_APK_CHANNEL") ?: "")
}
`;
}
fs.writeFileSync(buildGradle, appGradle);
require("../plugins/installStabilityNative.js").installStabilityNative(path.join(root, "android"));
console.log("Patched android project for monorepo local builds.");
