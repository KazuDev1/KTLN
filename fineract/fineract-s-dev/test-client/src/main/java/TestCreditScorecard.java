import org.apache.fineract.credit.scorecard.*;
import org.apache.fineract.credit.scorecard.models.Algorithm;
import org.apache.fineract.credit.scorecard.models.PredictionResponse;
import org.apache.fineract.credit.scorecard.services.AlgorithmsApi;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class TestCreditScorecard {
    public static void main(String[] args) {
        try {
            // Configure API client
            ApiClient apiClient = new ApiClient();
            apiClient.setBasePath("http://localhost:8000");
            
            // Create API instance
            AlgorithmsApi api = new AlgorithmsApi(apiClient);
            
            System.out.println("========================================");
            System.out.println("✅ Credit Scorecard Client Initialized");
            System.out.println("📡 API Base URL: " + apiClient.getBasePath());
            System.out.println("========================================");
            
            // 1. List available algorithms
            System.out.println("\n1️⃣  Fetching available algorithms...");
            List<Algorithm> algorithms = api.algorithmsList();
            System.out.println("   ✓ Found " + algorithms.size() + " algorithms");
            
            if (!algorithms.isEmpty()) {
                Algorithm firstAlg = algorithms.get(0);
                System.out.println("   📊 Example: " + firstAlg.getClassifier() + 
                                 " v" + firstAlg.getVersion() + 
                                 " (" + firstAlg.getStatus() + ")");
            }
            
            // 2. Make a prediction
            System.out.println("\n2️⃣  Making credit risk prediction...");
            
            // Sample loan application data with loan history features (for V2 models)
            Map<String, Object> loanData = new HashMap<>();
            // Basic applicant info
            loanData.put("age", 35);
            loanData.put("sex", "male");
            loanData.put("job", 2);
            loanData.put("housing", "own");
            loanData.put("saving_accounts", "moderate");
            loanData.put("checking_account", "little");
            loanData.put("credit_amount", 5000);
            loanData.put("duration", 36);
            loanData.put("purpose", "business");
            // Loan history features (required for V2)
            loanData.put("num_previous_loans", 2);
            loanData.put("num_defaulted", 0);
            loanData.put("num_on_time_payments", 15);
            loanData.put("average_payment_delay", 2.5);
            loanData.put("months_since_last_loan", 12);
            loanData.put("loan_repayment_rate", 0.95);
            
            // Try different classifiers to compare
            String[] classifiers = {"RandomForestClassifierV2", "SVCV2", "MLPV2", "GradientBoostClassifierV2"};
            
            System.out.println("\n📊 Testing multiple classifiers:");
            PredictionResponse prediction = null;
            
            for (String clf : classifiers) {
                try {
                    prediction = api.algorithmsPredict(
                        clf,           // classifier
                        "0.0.2",       // version
                        "german",      // dataset
                        null,          // status
                        loanData       // request body
                    );
                    System.out.println(String.format("   %s: %.2f%% (%s)", 
                        clf, prediction.getProbability() * 100, prediction.getLabel()));
                } catch (Exception e) {
                    System.out.println("   " + clf + ": ERROR - " + e.getMessage());
                }
            }
            
            if (prediction == null) {
                throw new Exception("All classifiers failed");
            }
            
            System.out.println("   ✓ Prediction completed!");
            System.out.println("   📈 Risk Label: " + prediction.getLabel());
            System.out.println("   📊 Probability: " + String.format("%.2f%%", prediction.getProbability() * 100));
            System.out.println("   🎨 Risk Color: " + prediction.getColor());
            System.out.println("   🔬 Method: " + prediction.getMethod());
            System.out.println("   🆔 Request ID: " + prediction.getRequestId());
            
            System.out.println("\n========================================");
            System.out.println("✅ All tests passed successfully!");
            System.out.println("========================================");
            
        } catch (ApiException e) {
            System.err.println("\n❌ API Error:");
            System.err.println("   Status: " + e.getCode());
            System.err.println("   Message: " + e.getMessage());
            System.err.println("   Response: " + e.getResponseBody());
            System.err.println("\n💡 Make sure Python backend is running:");
            System.err.println("   python manage.py runserver 0.0.0.0:8000");
        } catch (Exception e) {
            System.err.println("\n❌ Unexpected error: " + e.getMessage());
            System.err.println("\n💡 Troubleshooting:");
            System.err.println("   1. Check Python backend is running: http://localhost:8000");
            System.err.println("   2. Verify all JAR dependencies are in classpath");
            e.printStackTrace();
        }
    }
}