# HouseFished

*The flat looked huge online. Check its photos before you visit or pay.*

Give HouseFished a photo from a rental listing. It works out how big the room really is, puts your bed in it, and shows what the photo does to look better than the room. Then it writes the message to the agent for you. It's for anyone who has to choose a home in a city they can't visit first.

**Try it:** [housefished.vercel.app](https://housefished.vercel.app). No login. The first room opens by itself. Press "Check your own photo" to try any room photo. It never leaves your device.

**Code:** [github.com/z-lovejeet/housefished](https://github.com/z-lovejeet/housefished), MIT licence.

[PICTURE: docs/own.jpg, "One photo, checked: size, bed, lens, AI mark, and the message to send"]

## The problem

There's a new word for it: housefishing. The flat in the photos isn't the flat you get.

- BBC Verify checked 4,902 Manhattan rental listings in November 2026. In **1,428 of them (29%)**, at least one of the first three photos carried an AI watermark. The edits ranged from light retouching to changed layouts. [Source](https://www.bbc.co.uk/news/articles/cw62p0vv2g62o)
- In a July 2026 survey of 906 recent UK home buyers, **21% had viewed a home whose photos were digitally altered**. The most common change was a room made to look larger. (A company survey, by House Buyer Bureau.) [Source](https://www.housebuyerbureau.co.uk/housefishing)

From **1 January 2027**, anyone advertising a rental in California has to label digitally altered photos and show the originals ([AB 2025](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB2025)). That asks the advertiser to be honest. It doesn't give the renter a way to check, and it doesn't cover wide lenses, which make a small room look big without any editing.

A student moving abroad often has to pay before seeing the room. That's who I built this for.

## What it does

You drop in one photo, or paste a screenshot. A few seconds later you know:

1. **How big the room really is.** Wall to wall, ceiling, and from the camera to the far wall. The best estimate comes first, then the range the truth lies in nine times out of ten.
2. **If your bed fits.** The photo opens up into a 3D room. The furniture in it is taken out, and your bed drops in at true size. You can slide it from wall to wall.
3. **How long anything in the photo is.** A tape measure with two ends you can drag: the wall for your desk, the window for your curtains.
4. **What the lens does.** "Taken with a very wide lens. Everything looks about 1.6 times further away than in a normal phone photo."
5. **If the picture carries a mark of AI.** It finds the star that Google's Gemini app puts in the corner, and the standard labels inside the file.
6. **If the listing's own size can be true.** Paste "3.5m x 4.2m", and it checks if this photo can be that room.
7. **What to ask.** All of this becomes a polite message to the agent, ready to copy.

Do you know one true length, such as the height of a door? Type it in, and every other size gets corrected.

On prepared photos the site also shows the hardest check: **do two photos of the same room agree?** "Photo 1 shows a door here. Photo 2 shows the same spot as plain wall." It shows both spots straight on and explains how it knows.

[PICTURE: docs/bed.jpg, "A real empty bedroom from one photo, with a double bed at true size"]

[PICTURE: docs/photos.jpg, "The same spot in two photos. I painted over the door myself, to test it"]

## How the AI works

A photo has no sizes in it. A small room through a wide lens looks just like a big room through a normal one. These are the steps, and what each model adds:

- **Depth Anything 3 Metric Large** estimates how far away every point in the photo is. It's a 1.3 GB model made for big computers. I squeezed most of its 334 million numbers to 4 bits, so that it's 201 MB and **runs inside the browser**, with a graphics chip or without. On real rooms the squeezed model was as accurate as the full one.
- **Depth Anything V2 Small** (27 MB) gives a quick first look while the accurate model downloads.
- **My geometry code** turns distances into a room. Listings don't say which lens was used, but rooms are square: only the right lens makes floor, walls and ceiling square to each other. Then it looks for real walls. Cupboards have flat fronts too, and small rooms are photographed from the doorway, so the door frame must not be mistaken for the room.
- **The star finder** uses no AI model. Gemini's star always sits the same distance from the corner, counted in its own size, and the picture is even on both sides of its outline.
- For two photos, **Depth Anything 3 Base** proposes where both cameras stood. **ALIKED and LightGlue** match small details and propose their own answer, and the walls of the room give a third one. A placement only counts when two different methods agree. **Grounding DINO** finds windows, doors, radiators and fireplaces. Then the same spot is cut out of both photos, turned so you look at it straight on, and compared.

None of this is a chatbot. No photo is sent anywhere, there is no server, and the site needs no key. So it costs nothing to run and can't go down because a free limit was reached.

[PICTURE: docs/how.jpg]

## Results

I had no rooms I could measure with a tape. So I tested on public collections of real rooms that researchers had measured with laser scanners and depth cameras. I set my rules on some rooms, locked them, and then scored them on others.

<!-- results: written by eval/report.py -->
| What was tested | Result |
| --- | --- |
| Distance to a side wall, 23 real rooms | typically 8.1% off, worst 23.7%. The range held the truth in 39 of 41 photos |
| Ceiling height, 13 real rooms | typically 3.2% off, worst 11.4%. The range held the truth in 22 of 25 photos |
| Tape measure between two spots, 79 real rooms | typically 6.6% off. The range held the truth for 2270 of 2520 random distances |
| The same, once you type in one true length, such as a door | typical error of a photo: side wall 10.1% down to 6.8%, ceiling 3.3% down to 1.9% |
| False alarms on untouched pairs of photos | 0 of 71 in real rooms, 0 of 36 in drawn rooms |
| Painted-over doors and windows caught | 6 of 10 in real rooms, 7 of 12 in drawn rooms |
| Gemini's star in the corner | 0 false alarms on 777 real photos. Found 726 of 777 stars that we pasted in |
<!-- /results -->

What isn't good yet:

- The distance to the far wall depends on the lens, and it's the weakest number. The site shows a wide range for it.
- The photo comparison misses many edits, and it couldn't compare half of the honest pairs from real rooms. It's built to stay quiet when it isn't sure, because a wrong alarm could make somebody turn down a good home.
- The real edits I could test were 10 painted-over doors in 2 rooms. That's a small test.
- In 3 of 12 cases it compared photos of two different drawn rooms by mistake. No false alarm came of it, but rooms that look alike are its weak spot.
- It knows one visible AI mark. Many AI pictures carry none, and the site says so.

Every number comes from a script in the repo, and all of them are in `eval/RESULTS.md`, including the ones that got worse.

## Responsible use

- It never says a photo is fake or that anybody lied. Wide lenses and staging are common and legal. It says what it sees, and what to ask.
- Every size comes with a range. The page tells you to ask for the measurements in writing.
- "Nothing found" doesn't mean the photo is unedited, and the page says so.
- Your photo stays on your device. A test in the repo checks that nothing is sent.
- The example photos are from public collections, with credit. I edited one of them myself, and one was made with Gemini. The page says both.

## What already exists

- **Audora** turns one photo into a true-size room you can walk through. It doesn't check the photo for tricks or compare photos.
- **Deadbolt** checks whether photos fit the claimed city and groups them by things like flooring. It doesn't measure rooms.
- **FauxLens** says whether a photo was made by AI. It doesn't check size, or photos against each other.
- A **Perspicax** guide tells renters to compare windows and doors between photos by eye. HouseFished does that step for you.

I found no tool that measures where listing photos contradict each other.

## Challenges and what I learned

**It broke on the first photo I tried myself.** Two days before submitting I gave it a small room seen from the doorway. It lost the left wall, filled the 3D view with torn pieces of door frame, and didn't notice that the picture was made by AI, although Gemini's star was in the corner. I found out why, taught the wall finder about doorways, and built the lens and star checks that same night. Now that picture is one of the examples on the site.

**My first photo comparison was perfect in the lab and useless on real photos.** On rooms I drew on the computer it never raised a false alarm. On real photos it also never raised one, because it could compare only 6 of 30 pairs. I kept five of the ten rooms aside, rebuilt the check on the other five, and then scored it once on the ones I'd kept.

**A big model can fit in a browser.** I first thought the accurate model needed a server. In 4 bits it's a seventh of its size, and it measures a photo in about a second on a laptop with a graphics chip.

**A test can flatter you.** My first star finder raised no false alarm on the photos I built it with. On fresh ones it raised three, all on shiny bits of furniture. Those photos then helped to fix it, and it was tested again on 777 others.

**What's next:** comparing your own photos in the browser too, more marks and kinds of edits, and real listings with their owners' permission.

## Built with

Python, PyTorch, OpenCV, TypeScript, Next.js, React, three.js, onnxruntime-web.

**Models:** Depth Anything 3 Metric Large and Base, Depth Anything V2 Metric Small, Grounding DINO, LightGlue (all Apache 2.0) and ALIKED (BSD 3-Clause).
**Data:** MuSHRoom (Tampere University, CC BY 4.0), iBims-1 (Technical University of Munich, CC BY 4.0), Poly Haven (CC0, photos by Sergej Majboroda and Greg Zaal).

A coding agent (Claude Code) helped write the code.
