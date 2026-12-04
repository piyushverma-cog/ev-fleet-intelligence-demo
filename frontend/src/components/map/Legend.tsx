export function Legend() {
  return (
    <div className="ev-map-legend">
      <span><i style={{ background: '#43A566' }} />Running</span>
      <span><i style={{ background: '#64748B' }} />Stopped</span>
      <span><i style={{ background: '#4F7FF0' }} />Charging</span>
      <span><i style={{ background: '#E77A2D' }} />Fault</span>
      <span><i style={{ background: '#D85850' }} />Offline (last known)</span>
    </div>
  );
}
