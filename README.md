# IXG Kitchen & Bar website

Every file sits in one folder. Keep it that way: the site expects it.

## Put it live
1. Create a new GitHub repository and upload all these files to it (not the zip, the files inside).
2. In Vercel: Add New, Project, pick the repository, Deploy. Leave every build setting as it is.
3. In the Vercel project: Storage, create an Upstash Redis database, and connect it to this project.
4. In the Vercel project: Settings, Environment Variables, add `ADMIN_PASSWORD` with at least 10 characters.
5. Deployments, open the latest one, Redeploy. Steps 3 and 4 only take effect after this.

Until steps 3 to 5 are done the site works, but it asks guests to call instead of booking online.

## Staff panel
Open `/admin` on the website. Staff can confirm bookings, change dishes, prices and photos, set the hours, add a WhatsApp number and post a notice.

## Use the restaurant's own photos
Upload a photo such as `paneer.jpg` to the repository, then type `paneer.jpg` in that dish's photo box in the staff panel. The two lift photos are set in `app.js`, under FLOORS. When every photo is real, untick "Mark photos as samples" in Settings.

## When you have the final web address
In `index.html`, change `/share.jpg` in the `og:image` line to the full address, for example `https://example.com/share.jpg`. WhatsApp and Facebook need it to show the preview picture.

## Preview on your computer
`LOCAL_DEV=1 ADMIN_PASSWORD=test-password-1 node dev.js`, then open http://localhost:3000. Bookings made this way disappear when you stop it.
