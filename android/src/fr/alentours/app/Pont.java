package fr.alentours.app;

import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Locale;

/** Ce que le site peut demander au téléphone. Appelé hors de l'écran principal. */
final class Pont {
  private final Accueil a;
  private TextToSpeech voix;
  private String aLire;

  Pont(Accueil a) { this.a = a; }

  /** Range la sauvegarde ou un tracé dans les Téléchargements. */
  @JavascriptInterface public boolean enregistrer(String nom, String texte) {
    return ranger(MediaStore.Downloads.EXTERNAL_CONTENT_URI, nom, nom.endsWith(".gpx") ? "application/gpx+xml" : "application/json", null, texte.getBytes(StandardCharsets.UTF_8)) != null;
  }

  @JavascriptInterface public void partager(String titre, String texte) {
    envoyer(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, titre).putExtra(Intent.EXTRA_TEXT, texte));
  }

  /** Range l'image dans Images, dossier Alentours, puis propose de l'envoyer. */
  @JavascriptInterface public void partagerImage(String nom, String base64) {
    Uri u = ranger(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, nom, "image/jpeg", Environment.DIRECTORY_PICTURES + "/Alentours", Base64.decode(base64, Base64.DEFAULT));
    if (u == null) a.runOnUiThread(() -> a.dire("L'image n'a pas pu être enregistrée."));
    else envoyer(new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
  }

  private void envoyer(Intent i) { a.runOnUiThread(() -> a.startActivity(Intent.createChooser(i, "Envoyer"))); }

  private Uri ranger(Uri ou, String nom, String sorte, String dossier, byte[] contenu) {
    try {
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom.replaceAll("[^\\w.-]", "_"));
      v.put(MediaStore.MediaColumns.MIME_TYPE, sorte);
      if (dossier != null) v.put(MediaStore.MediaColumns.RELATIVE_PATH, dossier);
      Uri u = a.getContentResolver().insert(ou, v);
      try (OutputStream s = a.getContentResolver().openOutputStream(u)) {
        s.write(contenu);
      }
      return u;
    } catch (Exception e) {
      return null;
    }
  }

  /** La copie du carnet : un petit dossier à part, emporté par la sauvegarde du téléphone (res/xml/sauvegarde.xml). */
  @JavascriptInterface public synchronized boolean garder(String sorte, String texte) {
    File f = copie(sorte);
    if (f == null) return false;
    File neuf = new File(f.getPath() + ".neuf");
    try {
      Files.createDirectories(f.getParentFile().toPath());
      Files.write(neuf.toPath(), texte.getBytes(StandardCharsets.UTF_8));
      return neuf.renameTo(f);
    } catch (IOException e) {
      return false;
    }
  }

  @JavascriptInterface public synchronized String garde(String sorte) {
    File f = copie(sorte);
    try {
      return f == null || !f.exists() ? "" : new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
    } catch (IOException e) {
      return "";
    }
  }

  private File copie(String sorte) { return "carnet".equals(sorte) || "photos".equals(sorte) ? new File(a.getFilesDir(), "carnet/" + sorte + ".json") : null; }

  /** Le lieu ou le texte reçu d'une autre application, une seule fois. */
  @JavascriptInterface public String recu() { return a.prendre(); }

  // ── lecture à voix haute ──
  @JavascriptInterface public synchronized void lire(String texte) {
    aLire = texte;
    if (voix != null) {
      parler();
      return;
    }
    voix = new TextToSpeech(a, etat -> {
      synchronized (this) {
        if (etat == TextToSpeech.SUCCESS && voix.setLanguage(Locale.FRANCE) >= TextToSpeech.LANG_AVAILABLE) {
          parler();
          return;
        }
        voix = null;
      }
      a.runOnUiThread(() -> a.dire("Ce téléphone n'a pas de voix française : regarde dans Réglages, Synthèse vocale."));
      a.signaler("lecture-finie", "");
    });
  }

  private void parler() {
    voix.setOnUtteranceProgressListener(new UtteranceProgressListener() {
      @Override public void onStart(String id) { }
      @Override public void onDone(String id) { if ("fin".equals(id)) a.signaler("lecture-finie", ""); }
      @SuppressWarnings("deprecation") @Override public void onError(String id) { a.signaler("lecture-finie", ""); }
    });
    String[] phrases = aLire.split("(?<=[.!?…])\\s+");
    for (int i = 0; i < phrases.length; i++) {
      String p = phrases[i].substring(0, Math.min(phrases[i].length(), TextToSpeech.getMaxSpeechInputLength() - 1));
      voix.speak(p, i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, i == phrases.length - 1 ? "fin" : "p" + i);
    }
  }

  @JavascriptInterface public synchronized void taire() { if (voix != null) voix.stop(); }

  synchronized void fermer() {
    if (voix != null) voix.shutdown();
    voix = null;
  }

  // ── balade et widget ──
  @JavascriptInterface public void veiller(String lieux) { a.runOnUiThread(() -> a.veiller(lieux)); }
  @JavascriptInterface public boolean veilleActive() { return Balade.active; }
  @JavascriptInterface public void arreterVeille() { a.stopService(new Intent(a, Balade.class)); }
  // ── marche enregistrée, impression, avis du ciel ──
  @JavascriptInterface public void commencerMarche() { a.runOnUiThread(a::marcher); }
  @JavascriptInterface public boolean marcheActive() { return Marche.active; }
  @JavascriptInterface public String positionsMarche() { return Marche.positions(a); }
  @JavascriptInterface public void arreterMarche() { a.stopService(new Intent(a, Marche.class)); }
  @JavascriptInterface public void oublierMarche() { Marche.oublier(a); }
  @JavascriptInterface public void imprimer(String titre) { a.runOnUiThread(() -> a.imprimer(titre)); }
  @JavascriptInterface public void prevoir(String liste) { Rappel.prevoir(a.getApplicationContext(), liste); }
  @JavascriptInterface public void aurores(int seuil) { Rappel.aurores(a.getApplicationContext(), seuil); }
  /** Demande une fois l'accord pour les notifications ; la réponse arrive par l'événement « avis ». */
  @JavascriptInterface public void demanderAvis() { a.runOnUiThread(a::demanderAvis); }
  @JavascriptInterface public void widget(String lieux) { Vignette.recevoir(a.getApplicationContext(), lieux); }
}
