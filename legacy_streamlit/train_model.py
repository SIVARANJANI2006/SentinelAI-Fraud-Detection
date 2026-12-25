import numpy as np
import joblib
from sklearn.ensemble import IsolationForest

np.random.seed(42)

# Generate sample transaction data
data = np.random.normal(
    loc=100,
    scale=30,
    size=(1000, 2)
)

# Train ML model
model = IsolationForest(
    contamination=0.05,
    random_state=42
)

model.fit(data)

# Save trained model
joblib.dump(model, "models/fraud_model.pkl")

print("Fraud Detection Model Trained Successfully!")
print("Model saved successfully!")