const { AppRegistry } = require('react-native');
const { runHeadlessVoiceTask } = require('./src/features/player/voice-headless');

AppRegistry.registerHeadlessTask('KugouVoiceCommand', () => runHeadlessVoiceTask);

require('expo-router/entry');
