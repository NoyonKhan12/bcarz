import type { NextPage } from 'next';

const Home: NextPage = () => {
  return (
    <div style={{ padding: '2rem' }}>
      <h1>Welcome to bCarz Customer Portal</h1>
      <p>Rent a car with ease!</p>
      
      <section style={{ marginTop: '2rem' }}>
        <h2>Getting Started</h2>
        <ul>
          <li>Register or login to your account</li>
          <li>Select your pickup and dropoff locations</li>
          <li>Choose your preferred vehicle type</li>
          <li>Review and confirm ride details</li>
          <li>Track your driver in real-time</li>
        </ul>
      </section>

      <div style={{ 
        background: '#f5f5f5', 
        padding: '1rem',
        marginTop: '2rem',
        borderRadius: '8px'
      }}>
        <h3>API Status</h3>
        <p>API is running on: {process.env.NEXT_PUBLIC_API_URL}</p>
      </div>
    </div>
  );
};

export default Home;
