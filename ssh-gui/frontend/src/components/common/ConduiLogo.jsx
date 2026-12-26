import "./ConduiLogo.css";
import keyttyIcon from "../../assets/images/keytty-icon.png";

export default function ConduiLogo({ horizontal = false, className = "", style }) {
  return (
    <span className={`keytty-brand${horizontal ? " horizontal" : ""} ${className}`} style={style} aria-label="keytty">
      <img src={keyttyIcon} alt="" className="keytty-brand-icon" draggable={false} />
      <span className="keytty-brand-word">key<span>tty</span></span>
    </span>
  );
}
