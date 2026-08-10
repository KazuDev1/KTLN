from pathlib import Path

import matplotlib.pyplot as plt
import xgboost as xgb


def save_feature_importance(model, name, charts_dir):
    charts_dir = Path(charts_dir)
    charts_dir.mkdir(parents=True, exist_ok=True)

    fig, ax = plt.subplots(figsize=(10, 6))
    xgb.plot_importance(
        model,
        max_num_features=10,
        ax=ax,
        importance_type="gain",
        title=f"Feature Importance (Gain) - {name}",
        xlabel="Gain Score",
    )
    fig.tight_layout()
    fig.savefig(charts_dir / f"{name}_feature_importance.png", dpi=300)
    plt.show()
    plt.close(fig)