async function test() {
  try {
    const loginRes = await fetch('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumber: '0987654321',
        password: 'Password@123',
      }),
    });
    const loginData = await loginRes.json();
    const token = loginData.data?.accessToken || loginData.accessToken;

    const res = await fetch(
      'http://localhost:3000/api/v1/borrower/credit-score',
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const data = await res.json();
    console.log('STATUS:', res.status);
    console.log('SUCCESS:', data);
  } catch (err: any) {
    console.error('ERROR:', err.message);
  }
}
test();
