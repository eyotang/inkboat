import { Application } from "nsh/desktop";
import { CliModels, DesktopUpdater } from "inkboat-updater";
import { SparkMicrophone, SpeechMemory } from "inkboat-voice";
// The macOS build injects the linked NSH module at the composition root.
import { desktop } from "./src/platform/desktop";
import { PiRuntime, RankExport, ReportExport, BackupFolder, LibraryLock, StudyLock } from "inkboat-native";
import { start } from "./src/entry/start";
desktop.saveSafetyZip = (folder, name, bytes) => BackupFolder.safety(folder, name, bytes);
desktop.saveChapterSnapshots = (folder, batch, copies) => BackupFolder.snapshots(folder, batch, copies);
desktop.scanBackupFolder = () => BackupFolder.scan();
desktop.backupFolder = BackupFolder;
desktop.libraryLock = LibraryLock;
desktop.studyLock = StudyLock;
desktop.saveStudyMarkdown = async (name, text) => {
  const verified = await ReportExport.save(name, text);
  return verified === "" ? false : verified;
};
desktop.saveRankCsv = (name, csv) => RankExport.save(name, csv);
desktop.cli = CliModels;
desktop.microphone = SparkMicrophone;
if (SpeechMemory.supported()) desktop.memorySpeech = SpeechMemory;
desktop.updater = {
  begin: DesktopUpdater.begin,
  receive: DesktopUpdater.receive,
  stop: DesktopUpdater.stop,
  install: DesktopUpdater.install,
  quit: () => Application.quit(),
};
start(PiRuntime, "desktop");
