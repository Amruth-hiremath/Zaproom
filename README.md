# Zaproom - Anonymous Chat Rooms

## Project Overview

Zaproom is a real-time anonymous chat application built with Firebase. Users can create temporary chat rooms where messages automatically disappear after 24 hours. No registration required - just create or join a room and start chatting anonymously.

## Features

- 🏠 **Homepage (/)**: Create new rooms or join existing ones
- 💬 **Real-time Chat**: Instant messaging with Firebase Realtime Database
- 👤 **Anonymous Identity**: Auto-generated nicknames for each room
- ⏰ **Disappearing Messages**: Messages auto-delete after 24 hours
- 👥 **Presence Tracking**: See who's currently online
- 📱 **Responsive Design**: Works on desktop and mobile
- 🔗 **Easy Sharing**: Copy room ID to clipboard

## Setup Instructions

### 1. Clone and Setup

```bash
git clone https://github.com/Amruth-hiremath/Zaproom.git
cd Zaproom
```

### 2. Firebase Configuration

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a new project or select existing one
3. Enable **Realtime Database** in Database section
4. Copy `public/js/firebase-init.example.js` to `public/js/firebase-init.js`:

```bash
cp public/js/firebase-init.example.js public/js/firebase-init.js
```

5. Update `public/js/firebase-init.js` with your Firebase config from Firebase Console:

```javascript
const firebaseConfig = {
    apiKey: "your-api-key",
    authDomain: "your-project.firebaseapp.com",
    databaseURL: "https://your-project-default-rtdb.firebaseio.com/",
    projectId: "your-project-id",
    storageBucket: "your-project.appspot.com",
    messagingSenderId: "123456789",
    appId: "your-app-id"
};
```

6. **IMPORTANT**: Never commit `firebase-init.js` to version control. It's already in `.gitignore`.

7. Update `.firebaserc` with your project ID:

```json
{
  "projects": {
    "default": "your-project-id"
  }
}
```

### 3. Firebase Database Rules

The database rules are already configured in `database_rules.json`. Deploy them using:

```bash
firebase deploy --only database
```

### 4. Deploy to Firebase Hosting

```bash
# Install Firebase CLI if not already installed
npm install -g firebase-tools

# Login to Firebase
firebase login

# Deploy the application
firebase deploy
```

## Project Structure

```
/
├── public/
│   ├── index.html          # Homepage (Stage 1)
│   ├── style.css           # Homepage styles
│   ├── js/
│   │   ├── firebase-init.js # Firebase configuration
│   │   ├── app.js          # Homepage functionality
│   │   └── room.js         # Chat room functionality
│   └── r/
│       ├── index.html      # Chat room page (Stage 2)
│       └── style.css       # Chat room styles
├── firebase.json           # Firebase hosting configuration
├── database_rules.json     # Database security rules
└── .firebaserc            # Firebase project configuration
```

## How It Works

### Stage 1: Homepage (/)

**URL**: `https://your-app.web.app/`

**Functionality**:
- **Create Room**: Generates a unique 6-character room ID and redirects to `/r/{roomId}`
- **Join Room**: Validates user input and redirects to the specified room
- **Room ID Generation**: Creates alphanumeric IDs (e.g., "A1B2C3")
- **Input Validation**: Ensures room IDs follow the correct format

**User Flow**:
1. User visits homepage
2. Clicks "Create Room" → generates ID → redirects to new room
3. OR enters room ID → clicks "Join" → redirects to existing room

### Stage 2: Chat Room (/r/:roomId)

**URL**: `https://your-app.web.app/r/{roomId}`

**Core Features**:

#### Client-Side Identity
- **Client ID**: Unique identifier stored in localStorage
- **Anonymous Nickname**: Generated per room (e.g., "SwiftFox42")
- **Persistence**: Identity maintained across browser sessions

#### Real-time Messaging
- **Firebase Query**: Orders by timestamp, limits to last 50 messages
- **Live Updates**: `child_added` listener for instant message delivery
- **Message Structure**:
  ```javascript
  {
    text: "Hello world!",
    timestamp: 1692153600000,
    clientId: "user_1692153500000_abc123",
    nickname: "SwiftFox42"
  }
  ```

#### Presence Tracking
- **Online Status**: Tracks users currently in the room
- **Auto Cleanup**: Uses Firebase's `onDisconnect()` to remove offline users
- **Presence Data**:
  ```javascript
  {
    nickname: "SwiftFox42",
    joinedAt: 1692153600000,
    lastSeen: 1692153700000
  }
  ```

#### Message Lifecycle
- **24-Hour TTL**: Messages automatically expire and get removed
- **Client-Side Cleanup**: Removes expired messages from UI
- **Database Cleanup**: Deletes expired messages from Firebase

## Technical Implementation

### Database Structure

```
rooms/
  {roomId}/
    createdAt: timestamp
    messageCount: number
    lastActivity: timestamp
    messages/
      {messageId}/
        text: string
        timestamp: number
        clientId: string
        nickname: string
    presence/
      {clientId}/
        nickname: string
        joinedAt: timestamp
        lastSeen: timestamp
```

### Key Technologies

- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Backend**: Firebase Realtime Database
- **Hosting**: Firebase Hosting
- **Real-time**: Firebase SDK for live updates
- **Storage**: Browser localStorage for identity persistence

### Security Features

- **Database Rules**: Validate message structure and content length
- **Input Sanitization**: Escape HTML to prevent XSS attacks
- **Rate Limiting**: Firebase built-in protection
- **Anonymous**: No personal data collection

## Development Tips

### Local Testing

1. Use Firebase emulator for local development:
```bash
firebase emulators:start
```

2. Update Firebase config to point to emulator during development

### Monitoring

- Use Firebase Console to monitor database usage
- Check Analytics for user engagement
- Monitor hosting bandwidth usage

### Performance Optimization

- Message limit (50) prevents excessive data loading
- Automatic cleanup reduces database size
- Efficient queries with proper indexing

## Troubleshooting

### Common Issues

1. **Messages not appearing**: Check Firebase database rules and network connection
2. **Room not found**: Verify room ID format and Firebase configuration
3. **Presence not updating**: Ensure `onDisconnect()` handlers are properly set
4. **Deployment fails**: Check Firebase CLI authentication and project configuration

### Debug Mode

Add to `firebase-init.js` for debugging:
```javascript
// Enable Firebase debugging
firebase.database.enableLogging(true);
```

## License

This project is open source and available under the MIT License.
