package com.seanime.coreaniyomi;

oneway interface IAniyomiCallback {
  void done(String callId, String json, String filePath);
  void failed(String callId, String kind, String message);
}
