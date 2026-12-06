// Push-only worker. Its URL and scope must stay
// /v2/onesignal/OneSignalSDKWorker.js for the life of the app.
// The cache worker is ../sw.js and must never be registered at this scope.
importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
