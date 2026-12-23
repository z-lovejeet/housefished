# HouseFished

*The flat looked huge online. See if its photos agree with each other.*

HouseFished takes the photos from a rental listing, estimates how big the room really is, puts a real bed in it, and shows where two photos of the same room don't agree. It's for anyone who has to choose a home in a city they can't visit first.

**Try it:** [LIVE LINK]. No login. The first room opens by itself. Under "Your own photo" you can measure any room photo, and the photo never leaves your device.

[PICTURE: docs/bed.jpg, "A real empty bedroom from one photo, with a double bed at true size"]

## The problem

There's a new word for it: housefishing. The flat in the photos isn't the flat you get.

- BBC Verify checked 4,902 Manhattan rental listings in November 2026. In **1,428 of them (29%)**, at least one of the first three photos carried an AI watermark. The edits ranged from light retouching to changed layouts. [Source](https://www.bbc.co.uk/news/articles/cw62p0vv2g62o)
- In a July 2026 survey of 906 recent UK home buyers, **21% had viewed a home whose photos were digitally altered**. The most common change was a room made to look larger. (A company survey, by House Buyer Bureau.) [Source](https://www.housebuyerbureau.co.uk/housefishing)

From **1 January 2027**, anyone advertising a rental in California has to label digitally altered photos and show the originals ([AB 2025](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB2025)). That asks the advertiser to be honest. It doesn't give the renter a way to check, and it doesn't cover wide lenses, which make a small room look big without any editing.

A student moving abroad often has to pay before seeing the room. That's who I built this for.

## What it does

1. **How big is it really?** From one photo it estimates the width and the ceiling height, always as a range. If the photo doesn't show enough, it says "can't tell".
2. **Will your bed fit?** The photo opens up into a 3D room, and a UK double or US queen drops in at true size. You can slide it from wall to wall and see how much floor is left.
3. **Do the photos agree?** It places two photos in one 3D room and looks at the same spot in both. "Photo 1 shows a door here. Photo 2 shows the same spot as plain wall." It shows both spots straight on, explains how it knows, and gives you a question to send the agent.
4. **Your own photo.** Drop in a listing photo or paste a screenshot. A small AI model runs inside your browser and measures it in a few seconds.

[PICTURE: docs/photos.jpg, "The same spot in two photos. We painted over the door ourselves, to test it"]

## How the AI works

A photo has no sizes in it. A small room through a wide lens looks just like a big room through a normal one. These are the steps, and what each model adds:

- **Depth Anything 3 Metric Large** estimates how far away every point in the photo is.
- **My geometry code** turns that into a room. Listings don't say which lens was used, but the room gives it away: only the right lens makes the walls meet at 90 degrees. On real photos the typical error was 7.7% when the corners gave the lens away, and 16.2% when it had to be guessed.
- **Depth Anything 3 Base** looks at two photos together and proposes where both cameras stood. **ALIKED and LightGlue** match small details and propose their own answer. The walls of the room give a third one. A placement only counts when two different methods agree and the photos back it up.
- **Grounding DINO** finds windows, doors, radiators and fireplaces: things that are built in and can't move between two photos.
- **The final step uses no AI model.** The same spot is cut out of both photos and turned so you look at it straight on. If one shows a door and hardly any edges are left in the other, the photos don't agree.
- **Depth Anything V2 Small** is the one that runs in your browser. I shrank it from 99 MB to 27 MB. It works with or without a graphics chip.

None of this is a chatbot, and no photo is sent to an AI company.

[PICTURE: docs/how.jpg]

## Results

I had no rooms I could measure with a tape. So I tested on public collections of real rooms that researchers had measured with laser scanners and depth cameras. I wrote down the rules for each test before looking at my results. For the photo check I kept rooms aside that played no part in developing it.

<!-- results: written by eval/report.py -->
| What was tested | Result |
| --- | --- |
| Distance to a side wall, 23 real rooms | typically 8.1% off, worst 23.7%. The range held the truth in 37 of 40 photos |
| Ceiling height, 13 real rooms | typically 3.2% off, worst 11.4%. The range held the truth in 22 of 25 photos |
| Tape measure between two spots, 79 real rooms | typically 6.7% off. The range held the truth for 2306 of 2560 random distances |
| False alarms on untouched pairs of photos | 0 of 71 in real rooms, 0 of 36 in drawn rooms |
| Painted-over doors and windows caught | 6 of 10 in real rooms, 7 of 12 in drawn rooms |
| Gemini's star in the corner | 0 false alarms on 777 real photos. Found 726 of 777 stars that we pasted in |
<!-- /results -->

What isn't good yet:

- It misses many edits, and it couldn't compare half of the honest pairs from real rooms. It's built to stay quiet when it isn't sure, because a wrong alarm could make somebody turn down a good home.
- The real edits I could test were 10 painted-over doors in 2 rooms. That's a small test.
- In 3 of 12 cases it compared photos of two different drawn rooms by mistake. No false alarm came of it, but rooms that look alike are its weak spot.
- The small browser model is rougher: typically 9.9% off, and 35.8% in the worst room. So it shows wider ranges.

Every number comes from a script in the repo, and all of them are in `eval/RESULTS.md`, including the ideas that didn't work.

## Responsible use

- It never says a photo is fake or that anybody lied. It says "these photos don't agree", and that it can't tell which one is right. Wide lenses and staging are common and legal.
- Every size is a range and an estimate, not a survey. The page tells you to ask for the measurements in writing.
- "Nothing found" doesn't mean the photos are unedited, and the page says so.
- Your own photo stays on your device. A test in the repo checks that nothing is sent.
- The example photos are from public collections, with credit. I edited one of them myself, and the page says that too.

## What already exists

- **Audora** turns one photo into a true-size room you can walk through. It doesn't compare photos.
- **Deadbolt** checks whether photos fit the claimed city and groups them by things like flooring. It doesn't measure rooms.
- **FauxLens** says whether a photo was made by AI. It doesn't check size, or photos against each other.
- A **Perspicax** guide tells renters to compare windows and doors between photos by eye. HouseFished does that step for you.

I found no tool that measures where listing photos contradict each other.

## Challenges and what I learned

**My first version was perfect in the lab and useless on real photos.** On rooms I drew on the computer it never raised a false alarm. On real photos it also never raised one, because it could compare only 6 of 30 pairs. The rules were too strict for real, cluttered rooms. I kept five of the ten rooms aside, rebuilt the check on the other five, and then scored it once on the ones I'd kept.

**A blank wall fools depth models.** When a door is painted over, the depth model thinks a board is standing right in front of the camera. I had to teach the check to trust the surroundings more than the spot itself.

**Cupboards look like walls.** My first wall finder happily measured from wardrobe to wardrobe. Now a wall only counts if it runs off the edge of the photo and has almost nothing behind it.

**What's next:** real listings with their owners' permission, more kinds of edits, and running the photo check in the browser too.

## Built with

Python, PyTorch, OpenCV, TypeScript, Next.js, React, three.js, onnxruntime-web.

**Models:** Depth Anything 3 Metric Large and Base, Depth Anything V2 Metric Small, Grounding DINO, LightGlue (all Apache 2.0) and ALIKED (BSD 3-Clause).
**Data:** MuSHRoom (Tampere University, CC BY 4.0), iBims-1 (Technical University of Munich, CC BY 4.0), Poly Haven (CC0, photos by Sergej Majboroda and Greg Zaal).

A coding agent (Claude Code) helped write the code.
