import numpy as np
from sklearn.ensemble import IsolationForest

def train_model():

    np.random.seed(42)

    normal_data = np.random.normal(
        loc=100,
        scale=30,
        size=(1000, 2)
    )

    model = IsolationForest(
        contamination=0.05,
        random_state=42
    )

    model.fit(normal_data)

    return model


def predict_fraud(model, amount):

    data = np.array([[amount, amount]])

    prediction = model.predict(data)

    score = model.decision_function(data)[0]

    risk_score = max(0, min(100, (0.5 - score) * 100))

    if prediction[0] == -1:
        result = "Suspicious"
    else:
        result = "Normal"

    return result, round(risk_score, 2)