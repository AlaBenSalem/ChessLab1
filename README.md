# ♟️ ChessLab

**Your chess journey. Your strategy. Your improvement.**

ChessLab is a modern chess platform designed to bring the complete chess experience into one place. Play against AI opponents, solve tactical puzzles, analyze your games, track your progress, and challenge your friends online.

## ✨ Features

### ♟️ Chess Gameplay
- Interactive chessboard with legal move validation.
- Smooth animations, drag-and-drop, and move highlighting.
- Move history and game controls.
- Pawn promotion and standard chess rules.
- Multiple game modes using the same chessboard experience.

### 🤖 Play Against Computer
- Play against Stockfish-powered AI.
- Adjustable difficulty levels.
- Computer rating progression.
- Real-time game evaluation.

### 🧩 Chess Puzzles
- Practice tactical positions from a large puzzle collection.
- Interactive puzzle solving.
- Track puzzle progress and statistics.
- Improve pattern recognition and calculation skills.

### 📊 Game Analysis & Review
- Analyze completed games using Stockfish.
- Evaluation bar and game evaluation graph.
- Move classification and accuracy statistics.
- Identify mistakes and missed opportunities.
- Review your games move by move.

### 👥 Multiplayer
- Play online with friends through private rooms.
- Create and join rooms using invitation links.
- Ranked and casual game modes.
- Choose your preferred color.
- Real-time gameplay powered by Socket.IO.
- Reconnection support and synchronized chess clocks.

### 👤 Accounts & Progress
- Firebase Authentication.
- User profiles and chess ratings.
- Game history and statistics.
- Separate rating progression for different game modes.

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Styling | Tailwind CSS, Native CSS |
| State Management | Zustand |
| Backend | Node.js, Express 5, TypeScript |
| Database | Firebase Firestore |
| Authentication | Firebase Authentication |
| Real-time Communication | Socket.IO |
| Chess Engine | Stockfish WebAssembly |
| Mobile | Capacitor (Android planned) |

## 📁 Project Structure

```text
ChessLab/
├── backend/
│   ├── src/
│   ├── Dockerfile
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── engine/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── store/
│   │   └── types/
│   └── package.json
│
├── firestore.rules
├── firestore.indexes.json
├── firebase.json
└── README.md
```

## 🚀 Getting Started

### Prerequisites

- Node.js (22 or newer recommended)
- npm
- Firebase project with Authentication and Firestore enabled

### 1. Clone the repository

```bash
git clone https://github.com/AlaBenSalem/ChessLab1.git
cd ChessLab1
```

### 2. Install dependencies

Backend:

```bash
cd backend
npm install
```

Frontend:

```bash
cd ../frontend
npm install
```

### 3. Configure environment variables

Configure the required environment variables for both frontend and backend.

- Frontend: Firebase Web configuration and backend API URL.
- Backend: Firebase Admin credentials and required server configuration.

Use the existing environment examples or project configuration as reference. Never commit `.env` files, service-account JSON files, or private credentials.

### 4. Run the backend

```bash
cd backend
npm run dev
```

### 5. Run the frontend

In another terminal:

```bash
cd frontend
npm run dev
```

Open the local URL displayed by Vite in your browser.

## 🧪 Testing & Build

Frontend:

```bash
cd frontend
npm test
npm run build
```

Backend:

```bash
cd backend
npm test
```

## 🔐 Security

- Firebase Authentication for user identity.
- Firebase Admin SDK for trusted backend operations.
- Firestore security rules.
- Environment-based configuration for sensitive credentials.
- Authenticated real-time multiplayer connections.

Never expose private service-account credentials or API secrets in the frontend or public repository.

## 🗺️ Roadmap

- [ ] Android application using Capacitor.
- [ ] iOS application.
- [ ] Enhanced game analysis and review.
- [ ] Expanded chess training features.
- [ ] Further multiplayer improvements.

## 👨‍💻 Author

**Ala Ben Salem**

GitHub: [@AlaBenSalem](https://github.com/AlaBenSalem)

---

<p align="center">
  <strong>ChessLab — Learn. Play. Analyze. Improve.</strong>
</p>
