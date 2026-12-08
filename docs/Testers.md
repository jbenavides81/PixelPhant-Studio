# Testing PixelPhantΩ Studio 3.4.0

Thank you for trying PixelPhantΩ Studio! It's a free video editor for Windows that works entirely offline. These steps take about 10 minutes to install, then as long as you like to try it.

## What you need

- **Windows 10 or 11, 64-bit.**
- **About 500 MB of free space** for the app, plus room for your videos and exports.
- **A graphics card helps** with 4K video, but isn't required.
- No account, no sign-in and no internet once it's downloaded. The app never connects to the internet.

## 1. Download it

1. Open the releases page: **https://github.com/jbenavides81/PixelPhant-Studio/releases**
2. Under **PixelPhantΩ Studio 3.4.0**, open **Assets** if it's closed, and click **PixelPhant-Studio-Setup-3.4.0.exe** (about 155 MB).
3. If your browser asks whether to keep the file, choose **Keep**. Browsers ask about programs they haven't seen often.

**Checking the download (optional).** This proves the file is exactly the one published. Open **PowerShell** from the Start menu, then type this and press Enter:

```powershell
Get-FileHash "$env:USERPROFILE\Downloads\PixelPhant-Studio-Setup-3.4.0.exe"
```

The long code after **Hash** should match the one on the releases page, under "Checking your download". If it doesn't, don't run the file: let me know.

## 2. Install it

1. Open your **Downloads** folder and double-click **PixelPhant-Studio-Setup-3.4.0.exe**.
2. **Windows will probably show "Windows protected your PC".** This is because the installer isn't signed yet, not because something is wrong. Click **More info**, then **Run anyway**.
3. Keep **Only for me** and click **Next**. It needs no administrator password.
4. Keep the suggested folder, or choose another, and click **Install**.
5. When it finishes, click **Finish**. The app starts.

Next time, start **PixelPhantΩ Studio** from the Start menu or the desktop.

## 3. Try it out

Anything you like, but here are some ideas:

1. On **Start**, click **New project**, and choose a size and frame rate.
2. Bring in some of your own videos, music or photos: **Import media**, or drag them in from File Explorer.
3. Drag clips onto the timeline. Cut a clip at the playhead with **S**, and trim the ends by dragging them.
4. Add a title from the **Titles** tab, and a transition between two clips.
5. Try **Colour** on a clip, and **Captions > Make captions from speech** on a clip with talking.
6. **File > Export** an MP4, and play it in another video player.
7. **Save** the project, close the app, and open the project again.

**Your files are safe.** The app never changes your videos, music or photos: a project only points at them, and every export is a new file.

**Help > Keyboard shortcuts** (F1) lists every shortcut.

## 4. Tell me what you think

Anything helps: what was confusing, what didn't work, what was slow, what you liked, and what you missed.

**If something goes wrong**, please send:
- **What you did,** step by step, and **what happened** (a screenshot helps: press **Windows + Shift + S**).
- **A screenshot of the About page.** It lists your graphics card and processor, which helps find problems that only happen on some PCs.
- **The kind of video,** if it's about a particular file: where it came from (a phone, a camera, a screen recording), and how long it is.

If the app closes unexpectedly, start it again and choose **Recover** to get your work back.

If you have a GitHub account, you can also report problems on the project's page, under **Issues > New issue > Report a problem**.

## Removing it

Open Windows **Settings > Apps > Installed apps**, find **PixelPhantΩ Studio**, click **…**, and choose **Uninstall**. Your projects, videos and exports are left alone. The app's settings and its cache stay in `%APPDATA%\PixelPhant Studio`, in case you install it again; delete that folder to remove them too.
