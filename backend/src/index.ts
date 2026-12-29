import mongoose from 'mongoose';
import { config } from './lib/config.js';
import { createApp } from './app.js';

await mongoose.connect(config.mongoUrl);
console.log(`MongoDB connected: ${config.mongoUrl.replace(/\/\/[^@]*@/, '//***@')}`);

createApp().listen(config.port, () => console.log(`API ready on http://localhost:${config.port}/api`));
