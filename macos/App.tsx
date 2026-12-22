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
desktop.saveStudyMarkdown = (name, text) => ReportExport.save(name, text);
desktop.saveRankCsv = (name, csv) => RankExport.save(name, csv);
start(PiRuntime, "desktop");
