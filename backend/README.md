# OpenMallet backend

The site is static (GitHub Pages), so reviews and the contact form go through a
small Google Apps Script web app that runs under the site owner's Google account.

- Reviews are saved to a Google Sheet called **OpenMallet reviews**, and their photos
  to a Drive folder called **OpenMallet review photos**.
- Reviews go live as soon as they're sent, whatever the rating. Each one is also
  emailed to the owner with a **Hide** link, which is for spam and abuse only. You can
  also change the `status` column in the sheet to `approved` or `hidden` by hand. The
  site picks up changes within 5 minutes.
- Contact messages arrive in the owner's inbox from "OpenMallet", with the visitor's
  attachments. Hitting Reply answers the visitor.

## Setting it up (or moving it to another account)

1. Go to <https://script.google.com>, signed in to the account that should receive the
   email, and create a new project called `OpenMallet backend`.
2. Paste `Code.gs` into the editor. In Project Settings, tick "Show appsscript.json"
   and paste `appsscript.json` too. Messages go to the account the script runs as, so there is no address to fill in.
3. Pick `setup` in the function menu and press Run. Google asks you to authorize the
   script (it needs Sheets, Drive and sending email as you). This creates the sheet and folder.
4. Deploy > New deployment > Web app. Execute as **Me**, access **Anyone**. Copy the URL
   ending in `/exec`.
5. Put that URL in `web/assets/js/config.js` as `apiUrl`, commit and push.

When you edit `Code.gs` later, use Deploy > Manage deployments > Edit > New version,
so the `/exec` URL stays the same.
