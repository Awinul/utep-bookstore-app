LIVE WEBSITE: https://awinul.github.io/utep-bookstore-app/
The site runs fully in the browser (no server needed). Orders are saved in
each visitor's own browser, so every device has its own separate data.
You can also just double-click public/index.html to open it locally.

UTEP Bookstore Order Fulfillment - Demo Website
=================================================

This is a real website with a server and a database file. It is not
just HTML pages. Follow these steps to run it.

STEP 1: Unzip this folder somewhere easy to find, like your Desktop.

STEP 2: Open the folder in VS Code.
  - Open VS Code.
  - File menu -> Open Folder.
  - Choose the "utep_app" folder you unzipped.

STEP 3: Open a terminal inside VS Code.
  - Terminal menu -> New Terminal.

STEP 4: Start the server. Type this and press Enter:

  node server.js

  You should see this message:
    UTEP Bookstore demo running at http://localhost:3000
    Press Ctrl+C to stop it.

STEP 5: Open the website.
  - Hold Ctrl and click the http://localhost:3000 link in the terminal.
  - Or open your browser yourself and go to: http://localhost:3000

STEP 6: Try it out.
  1. The home page IS the student ordering page. Pick some items,
     enter a name, and click "Place order." Your order shows up right
     away under "Recent orders" and you can watch its status change.
  2. Click "Staff Login" in the top menu (top right).
     Username: staff
     Password: 1234
  3. Once logged in, you'll see "Staff Pick List" and "Supervisor" in
     the menu. Open the order in Staff Pick List and mark items as
     found or not found.
  4. If you mark something "not found," go to "Supervisor" to resolve
     it (in stock with a shelf location, or out of stock).
  5. Go back to Staff Pick List and click "Verify & Complete Order"
     once everything is handled.
  6. Go back to Home. The order's status there updates automatically.

TO STOP THE SERVER:
  Click inside the terminal and press Ctrl+C.

TO RUN IT AGAIN LATER:
  Just repeat step 4 (node server.js) from inside the folder in VS Code.
  Your data is saved in the file data/db.json, so your orders will
  still be there next time, unless you delete that file.

ABOUT THE STAFF LOGIN
  Username "staff" and password "1234" are set near the top of
  server.js (look for STAFF_USERNAME and STAFF_PASSWORD) â€” change
  them there any time. This login is meant to keep a casual visitor
  from clicking into the Staff/Supervisor pages during a demo. It is
  NOT real security: there's no password hashing and no HTTPS, so
  don't reuse a real password here and don't use this to protect real
  student data. Also note: because the login is kept in the server's
  memory, everyone is logged out again if you restart the server â€”
  that's expected, just log in again.

NOTHING ELSE TO INSTALL
  This app only uses plain Node.js. There is no "npm install" step
  and no separate database program to set up. The database is the
  file data/db.json, created automatically the first time you run it.
  The page fonts load from Google Fonts over the internet; if you're
  offline they just fall back to your computer's normal fonts, so the
  app still works fine without internet.
