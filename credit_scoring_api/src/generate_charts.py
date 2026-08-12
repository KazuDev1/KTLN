from pathlib import Path

import matplotlib.pyplot as plt
import seaborn as sns
import xgboost as xgb
from sklearn.metrics import roc_curve, auc, confusion_matrix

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

def save_roc_curve(y_true, y_probs, name, charts_dir):
    charts_dir = Path(charts_dir)
    fpr, tpr, _ = roc_curve(y_true, y_probs)
    roc_auc = auc(fpr, tpr)

    fig, ax = plt.subplots(figsize=(7, 5))
    ax.plot(fpr, tpr, color="darkorange", lw=2, label=f"ROC curve (AUC = {roc_auc:.4f})")
    ax.plot([0, 1], [0, 1], color="navy", lw=2, linestyle="--")
    ax.set_xlabel("False Positive Rate")
    ax.set_ylabel("True Positive Rate")
    ax.set_title(f"ROC Curve - {name}")
    ax.legend(loc="lower right")
    ax.grid(True)
    fig.tight_layout()
    fig.savefig(charts_dir / f"{name}_roc_curve.png", dpi=300)
    plt.close(fig)

def save_confusion_matrix(y_true, y_pred, name, charts_dir):
    charts_dir = Path(charts_dir)
    cm = confusion_matrix(y_true, y_pred)

    fig, ax = plt.subplots(figsize=(6, 5))
    sns.heatmap(cm, annot=True, fmt="d", cmap="Blues", ax=ax,
                xticklabels=["Non-default", "Default"],
                yticklabels=["Non-default", "Default"])
    ax.set_ylabel("Actual")
    ax.set_xlabel("Predicted")
    ax.set_title(f"Confusion Matrix - {name}")
    fig.tight_layout()
    fig.savefig(charts_dir / f"{name}_confusion_matrix.png", dpi=300)
    plt.close(fig)

def save_grade_distribution(grades, name, charts_dir):
    charts_dir = Path(charts_dir)
    grade_counts = grades.value_counts().sort_index()

    fig, ax = plt.subplots(figsize=(8, 4))
    sns.barplot(x=grade_counts.index, y=grade_counts.values, palette="viridis", ax=ax)
    ax.set_title(f"Credit Grade Distribution - {name}")
    ax.set_xlabel("Grade")
    ax.set_ylabel("Count")
    fig.tight_layout()
    fig.savefig(charts_dir / f"{name}_grade_distribution.png", dpi=300)
    plt.close(fig)