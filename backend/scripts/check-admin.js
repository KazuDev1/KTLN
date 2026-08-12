const mongoose = require('mongoose');

async function main() {
  const uri = "mongodb://127.0.0.1:27017/p2p_lending";
  try {
    await mongoose.connect(uri);
    const db = mongoose.connection.db;
    const user = await db.collection('users').findOne({ email: 'admin@gmail.com' });
    console.log("Admin user found:", user);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(console.error);
