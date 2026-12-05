# 🚀 Deploy Riichi Tracker NOW

Your code is **READY TO DEPLOY**. The build passes (117/117 tests ✓).

## Quick Start (5 minutes)

### Option 1: Deploy via Cloudflare Pages (Recommended)

1. Go to: https://dash.cloudflare.com/sign-up
2. Create account (or sign in if you have one)
3. Add your domain to Cloudflare
4. Go to: https://dash.cloudflare.com → Pages
5. Click **"Create a project"** → **"Connect to Git"**
6. Select your GitHub fork: `Blxckmage/mochiten`
7. Set build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node.js version:** 26
8. Click **Deploy**
9. Your site will be live at: `https://mochiten.<your-account>.pages.dev`

### Option 2: Use Wrangler CLI (If you have Cloudflare account)

```bash
# Install wrangler globally
npm install -g wrangler

# Login to Cloudflare
wrangler login

# Deploy the Worker (Room server)
wrangler deploy

# Build and deploy Pages
npm run build
# Then upload dist/ manually to Pages
```

## Verify Deployment

Once deployed, test at your domain:
1. ✅ Open the app
2. ✅ Click "New Compass" (calculator works)
3. ✅ Click "New Room" (room creation works)
4. ✅ Check GitHub link in top-right (AGPL compliance)
5. ✅ Check footer for license link

## Current Status

| Component | Status |
|-----------|--------|
| Build | ✅ PASSING (117/117 tests) |
| Code | ✅ READY |
| Deployment | ⏳ Needs manual Cloudflare setup |

## What's Live in Code

✅ Rate limiting (10 rooms/IP/hour)
✅ Protocol validation
✅ AGPL compliance
✅ Multi-device sync
✅ Pen system (turn holder)
✅ Real-time Compass game sync

## Next Steps After Deployment

1. Test on real phones
2. Test multi-device sync across networks
3. Monitor Cloudflare dashboard
4. Share the URL!

---

**Questions?** Check `DEPLOYMENT.md` for detailed instructions.
