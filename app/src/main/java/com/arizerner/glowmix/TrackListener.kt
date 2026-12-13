package com.arizerner.glowmix

import android.service.notification.NotificationListenerService

/** Exists only so Android grants MediaSessionManager.getActiveSessions (song titles). It ignores notifications. */
class TrackListener : NotificationListenerService()
