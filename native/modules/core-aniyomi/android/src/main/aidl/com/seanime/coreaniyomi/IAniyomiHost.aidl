package com.seanime.coreaniyomi;

import com.seanime.coreaniyomi.IAniyomiCallback;

interface IAniyomiHost {
  String load(String apkPath, String expectedPkg, String pinnedFingerprint);
  void call(String callId, String sourceId, String method, String argsJson, IAniyomiCallback cb);
  void cancel(String callId);
  void unload(String pkg);
}
