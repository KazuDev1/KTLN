import mongoose from 'mongoose';

async function run() {
  try {
    await mongoose.connect('mongodb://127.0.0.1:27017/p2p_lending?directConnection=true');
    const db = mongoose.connection.db;
    if (!db) throw new Error('No db connection');

    const user = await db.collection('users').findOne({ _id: new mongoose.Types.ObjectId('6a79b3f55ff4003dcff81d51') });
    console.log(JSON.stringify(user, null, 2));

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

run();
