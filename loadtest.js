import autocannon from 'autocannon';

const instance = autocannon({
  url: 'http://localhost:3000/api/users',
  connections: 1000,
  duration: 30,
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  setupClient: (client) => {
    client.setBody(JSON.stringify({
      email: `user${Date.now()}${Math.random()}@test.com`,
      name: `User ${Math.random()}`
    }));
  }
}, (err, result) => {
  console.log(result);
});

autocannon.track(instance);