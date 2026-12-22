// Manifeste de confidentialité des extensions iOS (widget et bouton Partager).
// Apple l'exige dans chaque bundle dont l'exécutable utilise une « required reason API », or `ios.privacyManifests`
// d'app.json ne couvre que l'app :
// https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api
// expo-widgets n'en écrit pas, et celui d'expo-share-intent n'annonce pas l'App Group.
// 1C8F.1 : UserDefaults partagés dans le même App Group. CA92.1 : UserDefaults du bundle lui-même.
// Les extensions sont aussi limitées à l'iPhone, comme l'app (supportsTablet: false).
const fs = require("fs");
const path = require("path");
const { withXcodeProject } = require("expo/config-plugins");

const FILE = "PrivacyInfo.xcprivacy";

const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>NSPrivacyAccessedAPITypes</key>
    <array>
      <dict>
        <key>NSPrivacyAccessedAPIType</key>
        <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
        <key>NSPrivacyAccessedAPITypeReasons</key>
        <array>
          <string>CA92.1</string>
          <string>1C8F.1</string>
        </array>
      </dict>
    </array>
    <key>NSPrivacyCollectedDataTypes</key>
    <array/>
    <key>NSPrivacyTracking</key>
    <false/>
  </dict>
</plist>
`;

const unquote = (value) => String(value ?? "").replace(/^"|"$/g, "");

/** Les cibles de type extension : identifiant et nom (le nom est aussi celui du dossier et du groupe Xcode). */
function extensionTargets(project) {
  return Object.entries(project.pbxNativeTargetSection())
    .filter(([, target]) => unquote(target.productType) === "com.apple.product-type.app-extension")
    .map(([uuid, target]) => ({ uuid, name: unquote(target.name) }));
}

/** La phase « Resources » de la cible elle-même (pbxResourcesBuildPhaseObj retombe sur celle de l'app si elle manque). */
function resourcesPhase(project, uuid) {
  const phases = project.hash.project.objects.PBXResourcesBuildPhase ?? {};
  const own = project.pbxNativeTargetSection()[uuid].buildPhases.find(({ value }) => phases[value]);
  return own ? phases[own.value] : null;
}

function addManifest(project, iosDir, { uuid, name }) {
  fs.writeFileSync(path.join(iosDir, name, FILE), MANIFEST);
  const phase = resourcesPhase(project, uuid);
  if (phase?.files.some((file) => file.comment.includes(FILE))) return;

  const group = project.findPBXGroupKey({ name });
  if (!group) throw new Error(`withExtensionPrivacy : groupe Xcode introuvable pour ${name}`);
  const objects = project.hash.project.objects;
  const fileRef = project.generateUuid();
  const buildFile = project.generateUuid();
  objects.PBXFileReference[fileRef] = { isa: "PBXFileReference", lastKnownFileType: "text.xml", path: FILE, sourceTree: '"<group>"' };
  objects.PBXFileReference[`${fileRef}_comment`] = FILE;
  objects.PBXBuildFile[buildFile] = { isa: "PBXBuildFile", fileRef, fileRef_comment: FILE };
  objects.PBXBuildFile[`${buildFile}_comment`] = `${FILE} in Resources`;
  project.getPBXGroupByKey(group).children.push({ value: fileRef, comment: FILE });

  const target = phase ?? project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", uuid).buildPhase;
  target.files.push({ value: buildFile, comment: `${FILE} in Resources` });
}

function limitToIphone(project, { uuid }) {
  const listId = project.pbxNativeTargetSection()[uuid].buildConfigurationList;
  const configs = project.pbxXCBuildConfigurationSection();
  for (const { value } of project.pbxXCConfigurationList()[listId].buildConfigurations) {
    configs[value].buildSettings.TARGETED_DEVICE_FAMILY = '"1"';
  }
}

module.exports = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const targets = extensionTargets(project);
    if (targets.length === 0) console.warn("withExtensionPrivacy : aucune extension trouvée, rien à faire.");
    for (const target of targets) {
      addManifest(project, config.modRequest.platformProjectRoot, target);
      limitToIphone(project, target);
    }
    return config;
  });
