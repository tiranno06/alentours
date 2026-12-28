package fr.alentours.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Toutes les 6 heures environ, même application fermée : regarde s'il y a une nouvelle version, et une aurore possible si l'avis est demandé. */
public final class Veille extends JobService {
  static void programmer(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.getPendingJob(1) == null) s.schedule(new JobInfo.Builder(1, new ComponentName(c, Veille.class)).setPeriodic(6 * 3600000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).setPersisted(true).build());
  }

  @Override public boolean onStartJob(JobParameters p) {
    new Thread(() -> {
      Rappel.regarderAurores(getApplicationContext());
      MiseAJour.regarder(getApplicationContext());
      MiseAJour.enSilence(getApplicationContext());
      jobFinished(p, false);
    }).start();
    return true;
  }

  @Override public boolean onStopJob(JobParameters p) { return false; }
}
