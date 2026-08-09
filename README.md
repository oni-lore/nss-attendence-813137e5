# NSS TapAttendance

I am building an attendance management website for an NSS (National Service Scheme) unit.

The system has two main types of users:

Moderators (faculty members or authorized volunteers) who conduct attendance.

Students (NSS volunteers) whose attendance is recorded.

Both the moderator and the student will have the website open on their respective phones.

I want to know whether the following workflow is technically possible for a web application:

The moderator starts an attendance session.

The student opens the website and is already identified by their NSS account/ID.

The student brings or taps their phone against the moderator's phone, similar to how contactless card payments work.

The moderator's device automatically recognizes which student is interacting with it (for example, John), and the system immediately marks John's attendance for the active session.

No QR codes, manual searching, or roll calls should be required.

Is this technically feasible in a browser-based web application? If yes, which web technologies would be used? If not, what is the closest practical solution that provides the same "tap your phone and attendance is marked" experience?

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://tap-n-track-attendance.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b6997dd6-669c-4cbb-af28-7fef1ae81501).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
