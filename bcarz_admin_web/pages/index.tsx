import type { NextPage } from 'next';

const AdminHome: NextPage = () => {
  return (
    <div style={{ padding: '2rem' }}>
      <h1>Welcome to bCarz Admin Dashboard</h1>
      <p>Manage your rent-a-car platform</p>
      
      <section style={{ marginTop: '2rem' }}>
        <h2>Dashboard Features</h2>
        <ul>
          <li>User Management</li>
          <li>Driver Verification & Approval</li>
          <li>Vehicle Management</li>
          <li>Ride Monitoring</li>
          <li>Payment Tracking</li>
          <li>Analytics & Reports</li>
          <li>Support Tickets</li>
        </ul>
      </section>

      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '1rem',
        marginTop: '2rem'
      }}>
        <div style={{ background: '#e3f2fd', padding: '1rem', borderRadius: '8px' }}>
          <h3>Quick Stats</h3>
          <p>Total Users: -</p>
          <p>Total Drivers: -</p>
          <p>Today's Rides: -</p>
          <p>Revenue: -</p>
        </div>
      </div>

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

export default AdminHome;
