import {start} from "../../src/entry/start";
import {desktop} from "../../src/platform/desktop";
import {scanLimit,scanResult} from "../../src/core/studyScan";
desktop.scanStudy=async(_,bytes)=>bytes.length>scanLimit?
  scanResult(["第⼀章 出航\n海风","第二章 归航\n灯塔"],0,[],true):
  scanResult(["a","x".repeat(scanLimit-2)],1,[0],true);
start();
