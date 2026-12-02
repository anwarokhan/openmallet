/**
 * OpenMallet backend: reviews and the contact form.
 *
 * Runs as a Google Apps Script web app under the site owner's Google account.
 *   - Reviews are stored in a Google Sheet ("OpenMallet reviews") and their
 *     photos in a Drive folder ("OpenMallet review photos").
 *   - Reviews are published as soon as they're sent, whatever the rating. The
 *     owner gets an email copy with a Hide link, to be used for spam or abuse
 *     only. The status column in the sheet can also be edited by hand
 *     (approved / hidden).
 *   - Contact messages are emailed to the owner, sent with the display name
 *     "OpenMallet", with the visitor's attachments and Reply-To set to them.
 *
 * Setup: see backend/README.md.
 */

// Messages go to the Google account the web app runs as (the site owner), so no address is kept in the code.
const OWNER_EMAIL = Session.getEffectiveUser().getEmail();
const SITE_URL = 'https://anwarokhan.github.io/openmallet/';
const FROM_NAME = 'OpenMallet';

const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;        // per photo, after the browser shrinks it
const MAX_ATTACHMENTS = 5;
const MAX_ATTACH_TOTAL = 18 * 1024 * 1024;      // Gmail caps a message at 25 MB
const MAX_SUBMISSIONS_PER_HOUR = 40;            // simple flood guard
const HEADERS = ['id', 'created', 'status', 'name', 'printer', 'material', 'rating', 'text', 'photos'];

/* ---------- setup ---------- */

/** Run once from the editor. Creates the sheet, the photo folder and the admin key. */
function setup() {
  const s = ensure_();
  Logger.log('Sheet: https://docs.google.com/spreadsheets/d/' + s.sheetId);
  Logger.log('Photos: https://drive.google.com/drive/folders/' + s.folderId);
}

function ensure_() {
  const p = PropertiesService.getScriptProperties();
  let sheetId = p.getProperty('SHEET_ID');
  if (!sheetId) {
    const ss = SpreadsheetApp.create('OpenMallet reviews');
    const sh = ss.getSheets()[0];
    sh.setName('Reviews');
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange('C2:C').setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['approved', 'hidden', 'pending']).build());
    sheetId = ss.getId();
    p.setProperty('SHEET_ID', sheetId);
  }
  let folderId = p.getProperty('FOLDER_ID');
  if (!folderId) {
    folderId = DriveApp.createFolder('OpenMallet review photos').getId();
    p.setProperty('FOLDER_ID', folderId);
  }
  let key = p.getProperty('ADMIN_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    p.setProperty('ADMIN_KEY', key);
  }
  return { sheetId: sheetId, folderId: folderId, key: key };
}

function sheet_() {
  return SpreadsheetApp.openById(ensure_().sheetId).getSheetByName('Reviews');
}

/* ---------- HTTP ---------- */

function doGet(e) {
  const q = (e && e.parameter) || {};
  try {
    if (q.action === 'approve' || q.action === 'hide') return moderate_(q);
    return json_({ ok: true, reviews: publicReviews_() });
  } catch (err) {
    return json_({ ok: false, error: 'Something went wrong on the server.' });
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'The form data could not be read.' });
  }
  if (body.website) return json_({ ok: true });          // honeypot field: bots fill it in
  if (!underLimit_()) return json_({ ok: false, error: 'Too many messages right now. Try again in an hour.' });
  try {
    if (body.type === 'review') return json_(addReview_(body));
    if (body.type === 'contact') return json_(contact_(body));
    return json_({ ok: false, error: 'Unknown form.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function underLimit_() {
  const c = CacheService.getScriptCache();
  const k = 'n' + Math.floor(Date.now() / 3600000);
  const n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), 3700);
  return n <= MAX_SUBMISSIONS_PER_HOUR;
}

/* ---------- reviews ---------- */

function publicReviews_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('public');
  if (hit) return JSON.parse(hit);
  const rows = sheet_().getDataRange().getValues().slice(1);
  const out = rows
    .filter(function (r) { return r[2] === 'approved'; })
    .map(function (r) {
      return {
        id: r[0],
        date: Utilities.formatDate(new Date(r[1]), 'UTC', 'yyyy-MM-dd'),
        name: r[3], printer: r[4], material: r[5], rating: Number(r[6]), text: r[7],
        photos: String(r[8] || '').split(',').filter(String).map(function (id) {
          return { thumb: 'https://lh3.googleusercontent.com/d/' + id + '=w480',
                   full: 'https://lh3.googleusercontent.com/d/' + id + '=w1600' };
        }),
      };
    })
    .reverse();
  cache.put('public', JSON.stringify(out), 300);
  return out;
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function addReview_(b) {
  const name = clean_(b.name, 60);
  const printer = clean_(b.printer, 60);
  const material = clean_(b.material, 30);
  const text = clean_(b.text, 800);
  const rating = Math.round(Number(b.rating));
  if (!name) return { ok: false, error: 'Add your name.' };
  if (!printer) return { ok: false, error: 'Say what printer you used.' };
  if (!material) return { ok: false, error: 'Pick the material you printed with.' };
  if (!(rating >= 1 && rating <= 5)) return { ok: false, error: 'Pick a rating from 1 to 5 stars.' };
  if (text.length < 10) return { ok: false, error: 'Write a few words about how it went.' };
  if (!b.consent) return { ok: false, error: 'Tick the box so your review can be shown on the site.' };

  const photos = (b.photos || []).slice(0, MAX_PHOTOS);
  const id = Utilities.getUuid().slice(0, 8);
  const folder = DriveApp.getFolderById(ensure_().folderId);
  const blobs = [], ids = [];
  photos.forEach(function (ph, i) {
    const blob = dataUrlBlob_(ph.data, 'review-' + id + '-' + (i + 1));
    if (!/^image\/(jpeg|png|webp)$/.test(blob.getContentType())) throw new Error('Photos have to be JPG, PNG or WebP.');
    if (blob.getBytes().length > MAX_PHOTO_BYTES) throw new Error('One of the photos is too big.');
    const f = folder.createFile(blob);
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    ids.push(f.getId());
    blobs.push(blob);
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sheet_().appendRow([id, new Date(), 'approved', name, printer, material, rating, text, ids.join(',')]);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove('public');

  const base = ScriptApp.getService().getUrl();
  const key = ensure_().key;
  const link = function (action) { return base + '?action=' + action + '&id=' + id + '&key=' + key; };
  const stars = '★★★★★'.slice(0, rating) + '☆☆☆☆☆'.slice(0, 5 - rating);
  MailApp.sendEmail({
    to: OWNER_EMAIL,
    name: FROM_NAME,
    subject: 'New review from ' + name + ' ' + stars,
    htmlBody:
      '<p><b>' + esc_(name) + '</b> rated their splint <b>' + rating + '/5</b>.</p>' +
      '<p>Printer: ' + esc_(printer) + '<br>Material: ' + esc_(material) + '<br>Photos: ' + ids.length + ' (attached)</p>' +
      '<blockquote style="border-left:4px solid #138377;margin:0;padding:.4em 1em">' + esc_(text).replace(/\n/g, '<br>') + '</blockquote>' +
      '<p>This review is already live on the site. Reviews go up as they are sent, good or bad. ' +
      'Only hide one if it is spam or abusive.</p>' +
      '<p><a href="' + link('hide') + '">Hide it (spam or abuse only)</a></p>',
    attachments: blobs,
  });
  return { ok: true };
}

function moderate_(q) {
  const s = ensure_();
  if (!q.key || q.key !== s.key) return HtmlService.createHtmlOutput('<p>That link isn\'t valid.</p>');
  const sh = sheet_();
  const ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(q.id)) {
      const status = q.action === 'approve' ? 'approved' : 'hidden';
      sh.getRange(i + 2, 3).setValue(status);
      CacheService.getScriptCache().remove('public');
      return HtmlService.createHtmlOutput(
        '<div style="font-family:system-ui;padding:2rem"><h2>Review ' + status + '.</h2>' +
        '<p><a href="' + SITE_URL + 'reviews.html" target="_top">See the reviews page</a></p></div>');
    }
  }
  return HtmlService.createHtmlOutput('<p>Couldn\'t find that review.</p>');
}

/* ---------- contact ---------- */

function contact_(b) {
  const name = clean_(b.name, 80);
  const email = clean_(b.email, 120);
  const message = clean_(b.message, 5000);
  if (!name) return { ok: false, error: 'Add your name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Check your email address so I can reply.' };
  if (!message) return { ok: false, error: 'Type a message.' };

  const files = (b.attachments || []).slice(0, MAX_ATTACHMENTS);
  let total = 0;
  const blobs = files.map(function (f) {
    const blob = dataUrlBlob_(f.data, clean_(f.name, 120) || 'attachment');
    total += blob.getBytes().length;
    return blob;
  });
  if (total > MAX_ATTACH_TOTAL) return { ok: false, error: 'Attachments add up to more than 18 MB.' };

  MailApp.sendEmail({
    to: OWNER_EMAIL,
    replyTo: email,
    name: FROM_NAME,
    subject: 'OpenMallet message from ' + name,
    body: message + '\n\n---\nFrom: ' + name + ' <' + email + '>\nSent with the contact form on ' + SITE_URL,
    htmlBody:
      '<div style="white-space:pre-wrap">' + esc_(message) + '</div>' +
      '<hr><p style="color:#555">From: ' + esc_(name) + ' &lt;' + esc_(email) + '&gt;<br>' +
      'Reply to this email to answer them. Sent with the contact form on ' + SITE_URL + '</p>',
    attachments: blobs,
  });
  return { ok: true };
}

/* ---------- helpers ---------- */

function dataUrlBlob_(dataUrl, name) {
  const m = /^data:([\w.+\/-]+)?(;base64)?,(.*)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('An attached file could not be read.');
  const type = m[1] || 'application/octet-stream';
  const bytes = Utilities.base64Decode(m[3]);
  let fname = name;
  if (!/\.\w+$/.test(fname)) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
    if (ext) fname += '.' + ext;
  }
  return Utilities.newBlob(bytes, type, fname);
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
