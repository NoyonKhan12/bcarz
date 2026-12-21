export default function ConsoleLoading() {
  return <div className="loading-shell" aria-busy="true" aria-label="Loading">
    <div className="skel" style={{ height: '2rem', width: '13rem' }} />
    <div className="loading-row">
      {[0, 1, 2, 3, 4].map(tile => <div key={tile} className="skel loading-tile" />)}
    </div>
    <div className="loading-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(20rem, 1fr))' }}>
      <div className="skel loading-block" />
      <div className="skel loading-block" />
    </div>
    <div className="skel loading-block" style={{ height: '12rem' }} />
  </div>;
}
