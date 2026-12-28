package fr.alentours.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.util.Locale;

/**
 * Enregistre le chemin d'une marche, même écran éteint. Démarré par la personne, visible tout du long dans une notification, arrêté depuis l'application ou au bout de 12 heures.
 * Chaque position est écrite aussitôt dans un fichier du téléphone : une coupure ne fait rien perdre. Rien n'est envoyé ; le fichier est effacé dès que le site a rangé la marche.
 */
public final class Marche extends Service implements LocationListener {
  private static final long DUREE = 12 * 3600000L;
  static volatile boolean active;
  private final Handler horloge = new Handler(Looper.getMainLooper());

  private static File fichier(Context c) { return new File(c.getFilesDir(), "marche.txt"); }

  static void demarrer(Context c) throws IOException {
    Files.deleteIfExists(fichier(c).toPath());
    c.startForegroundService(new Intent(c, Marche.class));
  }

  /** Une position par ligne : latitude longitude précision heure. */
  static String positions(Context c) {
    try {
      File f = fichier(c);
      return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : "";
    } catch (IOException e) {
      return "";
    }
  }

  static void oublier(Context c) { if (!active && !fichier(c).delete()) Log.i("Alentours", "marche : rien à effacer"); }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int drapeaux, int n) {
    NotificationManager m = getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel("marche", "Marche enregistrée", NotificationManager.IMPORTANCE_LOW));
    PendingIntent ouvrir = PendingIntent.getActivity(this, 0, new Intent(this, Accueil.class), PendingIntent.FLAG_IMMUTABLE);
    try {
      startForeground(2, new Notification.Builder(this, "marche").setSmallIcon(R.drawable.repere).setContentTitle("Ta marche s'enregistre").setContentText("Même écran éteint. Touche pour voir ou arrêter.").setOngoing(true).setContentIntent(ouvrir).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
    } catch (Exception e) {
      Log.w("Alentours", "marche : " + e.getMessage());
      stopSelf();
      return START_NOT_STICKY;
    }
    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      stopSelf();
      return START_NOT_STICKY;
    }
    LocationManager l = getSystemService(LocationManager.class);
    l.removeUpdates(this);
    String source = l.hasProvider(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER;
    l.requestLocationUpdates(source, new LocationRequest.Builder(5000).setMinUpdateDistanceMeters(5).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build(), getMainExecutor(), this);
    horloge.removeCallbacksAndMessages(null);
    horloge.postDelayed(this::stopSelf, DUREE);
    active = true;
    Log.i("Alentours", "marche : commencée");
    if (Accueil.visible != null) Accueil.visible.signaler("marche", "oui");
    return START_NOT_STICKY;
  }

  @Override public void onLocationChanged(Location p) {
    try {
      Files.write(fichier(this).toPath(), String.format(Locale.ROOT, "%.6f %.6f %.0f %d%n", p.getLatitude(), p.getLongitude(), p.getAccuracy(), p.getTime()).getBytes(StandardCharsets.UTF_8), StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    } catch (IOException e) {
      Log.w("Alentours", "marche : position non écrite");
    }
  }

  @Override public void onProviderDisabled(String s) { }
  @Override public void onProviderEnabled(String s) { }

  @Override public void onDestroy() {
    active = false;
    horloge.removeCallbacksAndMessages(null);
    getSystemService(LocationManager.class).removeUpdates(this);
    super.onDestroy();
  }
}
