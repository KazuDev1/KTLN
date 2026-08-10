# src/utils.py
import math

def pd_to_score(pd: float, target_score: int = 650, target_odds: float = 10.0, pdo: int = 50) -> int:
    """
    Chuyển đổi Xác suất vỡ nợ (PD) thành Credit Score.
    Đã hiệu chỉnh: PD ~ 10% sẽ đạt khoảng 650-700 điểm (Hạng B/C).
    """
    pd = max(min(pd, 0.9999), 0.0001)
    
    odds = (1.0 - pd) / pd
    factor = pdo / math.log(2)
    offset = target_score - (factor * math.log(target_odds))
    
    score = offset + (factor * math.log(odds))
    
    return int(round(max(min(score, 850), 300)))

def score_to_grade(score: int) -> str:
    """
    Phân hạng Loan Grade dựa trên Credit Score.
    """
    if score >= 750:
        return "A"
    elif score >= 700:
        return "B"
    elif score >= 650:
        return "C"
    elif score >= 600:
        return "D"
    elif score >= 550:
        return "E"
    elif score >= 500:
        return "F"
    else:
        return "G"